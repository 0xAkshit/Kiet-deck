import express from 'express';
import cors from 'cors';
import axios from 'axios';
import CryptoJS from 'crypto-js';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Lightweight .env loader for local development (never load local .env on Vercel serverless)
const envPath = path.join(__dirname, '..', '.env');
if (!process.env.VERCEL && fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim();
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3001;

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const EXPLICIT_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || '';
const GOOGLE_HOSTED_DOMAIN = process.env.GOOGLE_HOSTED_DOMAIN || '';
const COOKIE_SECRET = crypto
  .createHash('sha256')
  .update(process.env.SESSION_SECRET || GOOGLE_CLIENT_SECRET || 'kiet-deck-local-secret')
  .digest();

function getRedirectUri(req) {
  if (EXPLICIT_REDIRECT_URI) return EXPLICIT_REDIRECT_URI;
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.get('host');
  return `${proto}://${host}/api/auth/google/callback`;
}

// Stateless AES-256-GCM encrypted cookie store (works on Vercel serverless + Render + localhost)
function sealSession(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', COOKIE_SECRET, iv);
  const json = JSON.stringify(obj);
  const enc = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

function unsealSession(token) {
  try {
    const [ivB64, tagB64, encB64] = token.split('.');
    if (!ivB64 || !tagB64 || !encB64) return null;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      COOKIE_SECRET,
      Buffer.from(ivB64, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(encB64, 'base64url')),
      decipher.final(),
    ]);
    return JSON.parse(dec.toString('utf8'));
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

function getGoogleSession(req) {
  const headerToken = req.headers['x-google-session'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    const session = unsealSession(headerToken.trim());
    if (session && session.clientId === GOOGLE_CLIENT_ID) return session;
  }
  const cookies = parseCookies(req);
  const sealed = cookies.kd_gsid;
  if (!sealed) return null;
  const session = unsealSession(sealed);
  if (!session || session.clientId !== GOOGLE_CLIENT_ID) return null;
  return session;
}

function clearGoogleSessionCookie(req, res) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `kd_gsid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps ? '; Secure' : ''}`
  );
}

function setGoogleSessionCookie(req, res, session) {
  const sealed = sealSession({ ...session, clientId: GOOGLE_CLIENT_ID });
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `kd_gsid=${sealed}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${isHttps ? '; Secure' : ''}`
  );
  res.setHeader('X-Google-Session', sealed);
  return sealed;
}

const CYBERVIDYA_BASE = 'https://kiet.cybervidya.net/api';

// AES-128-CBC parameters used by CyberVidya web portal
const AES_KEY = CryptoJS.enc.Base64.parse('NPdLWA5w7yFQhPeUuKmO/A==');
const AES_IV = CryptoJS.enc.Base64.parse('bV5V6nK4phvQG9ZhkAjugQ==');

function encryptCredential(plainText) {
  return CryptoJS.AES.encrypt(plainText, AES_KEY, {
    iv: AES_IV,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  }).toString();
}

const BROWSER_HEADERS = {
  Accept: 'application/json, text/plain, */*',
  Origin: 'https://kiet.cybervidya.net',
  Referer: 'https://kiet.cybervidya.net/',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'sec-ch-ua-platform': '"Windows"',
  'Sec-Fetch-Site': 'same-origin',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Dest': 'empty',
};

app.use(
  cors({
    exposedHeaders: ['X-Google-Session', 'X-Cyber-Cookie'],
  })
);
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'KIET Deck CyberVidya Proxy' });
});

// --- Google OAuth (Backend Auto-OTP) ---

app.get('/api/auth/google/status', (req, res) => {
  const cookies = parseCookies(req);
  const session = getGoogleSession(req);
  if (cookies.kd_gsid && !session) {
    clearGoogleSessionCookie(req, res);
  }
  res.json({
    configured: Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET),
    connected: Boolean(session),
    email: session?.email || null,
    webClientId: GOOGLE_CLIENT_ID || null,
  });
});

app.get('/api/auth/google/start', (req, res) => {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return res.status(400).send('Google OAuth is not configured on the server (.env missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).');
  }
  const isMobile = req.query.platform === 'mobile';
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: getRedirectUri(req),
    response_type: 'code',
    scope: 'openid email https://www.googleapis.com/auth/gmail.readonly',
    access_type: 'offline',
    prompt: 'select_account consent',
    ...(isMobile ? { state: 'mobile' } : {}),
    ...(GOOGLE_HOSTED_DOMAIN ? { hd: GOOGLE_HOSTED_DOMAIN } : {}),
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

const recentOAuthExchanges = new Map();

function renderMobileAuthBridgeHtml({ deepLink, errorMsg }) {
  const safeHref = deepLink
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const safeJsonLink = JSON.stringify(deepLink);
  const title = errorMsg ? 'Google Sign-In Failed' : 'Connected to KIET Deck';
  const subtitle = errorMsg
    ? 'Tap below to return to KIET Deck and try again.'
    : 'Returning to KIET Deck app automatically...';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title}</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#000;color:#fafafa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:24px;text-align:center}
    .card{max-width:360px;width:100%;background:#0b0c10;border:1px solid #232530;border-radius:20px;padding:26px}
    .badge{width:46px;height:46px;border-radius:13px;background:#ea580c;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:17px;margin-bottom:14px}
    h1{font-size:19px;margin:0 0 8px}
    p{font-size:13.5px;color:#9297a8;margin:0 0 20px;line-height:1.45}
    a.btn{display:inline-block;width:100%;box-sizing:border-box;background:#ea580c;color:#fff;text-decoration:none;font-weight:700;font-size:14.5px;padding:13px 16px;border-radius:12px}
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">K/</div>
    <h1>${title}</h1>
    <p>${subtitle}</p>
    <a class="btn" href="${safeHref}">Open KIET Deck App</a>
  </div>
  <script>
    setTimeout(function(){ window.location.replace(${safeJsonLink}); }, 60);
  </script>
</body>
</html>`;
}

app.get('/api/auth/google/callback', async (req, res) => {
  const isMobile = req.query.state === 'mobile';
  const sendMobileOrRedirect = (url, isError = false) => {
    if (!isMobile) return res.redirect(url);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res
      .status(200)
      .type('html')
      .send(renderMobileAuthBridgeHtml({ deepLink: url, errorMsg: isError }));
  };
  const failRedirect = (reason) =>
    isMobile
      ? `kietdeck://auth?google_error=${encodeURIComponent(reason)}`
      : `/?google_error=${encodeURIComponent(reason)}`;

  const code = req.query.code;
  if (typeof code !== 'string' || !code) {
    const reason = typeof req.query.error === 'string' ? req.query.error : 'cancelled';
    return sendMobileOrRedirect(failRedirect(reason), true);
  }

  // Deduplicate single-use Google authorization codes (Chrome Custom Tabs may re-hit callback URL)
  const now = Date.now();
  for (const [k, v] of recentOAuthExchanges.entries()) {
    if (now - v.createdAt > 120_000) recentOAuthExchanges.delete(k);
  }

  let exchangePromise = recentOAuthExchanges.get(code)?.promise;
  if (!exchangePromise) {
    const redirectUri = getRedirectUri(req);
    exchangePromise = (async () => {
      const tokenRes = await axios.post(
        'https://oauth2.googleapis.com/token',
        new URLSearchParams({
          code,
          client_id: GOOGLE_CLIENT_ID,
          client_secret: GOOGLE_CLIENT_SECRET,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15000 }
      );

      const { access_token, refresh_token, expires_in } = tokenRes.data || {};
      if (!access_token) {
        throw Object.assign(new Error('token_missing'), { codeTag: 'token_missing' });
      }

      const userRes = await axios.get('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${access_token}` },
        timeout: 10000,
      });

      return {
        accessToken: access_token,
        refreshToken: refresh_token || null,
        expiresAt: Date.now() + (expires_in || 3500) * 1000,
        email: userRes.data?.email || 'KIET Gmail',
      };
    })();
    recentOAuthExchanges.set(code, { createdAt: now, promise: exchangePromise });
  } else {
    console.log('[GOOGLE OAUTH DEDUPE] Reusing exchanged session for duplicate callback request');
  }

  try {
    const session = await exchangePromise;
    const sealed = setGoogleSessionCookie(req, res, session);
    if (isMobile) {
      return sendMobileOrRedirect(
        `kietdeck://auth?gsid=${encodeURIComponent(sealed)}&email=${encodeURIComponent(session.email)}`,
        false
      );
    }
    res.redirect('/?google=connected');
  } catch (err) {
    recentOAuthExchanges.delete(code);
    const gErr = err?.response?.data;
    console.log('[GOOGLE OAUTH ERR]', gErr || err.message);
    const codeTag =
      err?.codeTag || (typeof gErr?.error === 'string' ? gErr.error : 'oauth_failed');
    return sendMobileOrRedirect(failRedirect(codeTag), true);
  }
});

app.post('/api/auth/google/native', async (req, res) => {
  const { serverAuthCode } = req.body || {};
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return res.status(400).json({ message: 'Google OAuth is not configured on the server.' });
  }
  if (typeof serverAuthCode !== 'string' || !serverAuthCode.trim()) {
    return res.status(400).json({ message: 'Missing serverAuthCode.' });
  }

  try {
    const tokenRes = await axios.post(
      'https://oauth2.googleapis.com/token',
      new URLSearchParams({
        code: serverAuthCode.trim(),
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        grant_type: 'authorization_code',
      }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15000 }
    );

    const { access_token, refresh_token, expires_in } = tokenRes.data || {};
    if (!access_token) {
      return res.status(400).json({ message: 'Google token response missing access_token.' });
    }

    const userRes = await axios.get('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${access_token}` },
      timeout: 10000,
    });

    const session = {
      accessToken: access_token,
      refreshToken: refresh_token || null,
      expiresAt: Date.now() + (expires_in || 3500) * 1000,
      email: userRes.data?.email || 'KIET Gmail',
    };

    const sealed = setGoogleSessionCookie(req, res, session);
    res.json({ ok: true, gsid: sealed, email: session.email });
  } catch (err) {
    const gErr = err?.response?.data;
    console.log('[GOOGLE NATIVE ERR]', gErr || err.message);
    res.status(400).json({
      message: gErr?.error_description || gErr?.error || err.message || 'Native Google sign-in failed.',
    });
  }
});

app.post('/api/auth/google/disconnect', (req, res) => {
  clearGoogleSessionCookie(req, res);
  res.json({ ok: true });
});

async function refreshGoogleTokenIfNeeded(session, req, res) {
  if (Date.now() < session.expiresAt - 30_000) {
    return session.accessToken;
  }
  if (!session.refreshToken) return null;

  try {
    const tokenRes = await axios.post(
      'https://oauth2.googleapis.com/token',
      new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        refresh_token: session.refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15000 }
    );

    session.accessToken = tokenRes.data.access_token;
    session.expiresAt = Date.now() + (tokenRes.data.expires_in || 3500) * 1000;
    setGoogleSessionCookie(req, res, session);
    return session.accessToken;
  } catch (err) {
    console.log('[GMAIL REFRESH ERR]', err?.response?.data || err.message);
    return null;
  }
}

function decodeBase64Url(str) {
  try {
    return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  } catch {
    return '';
  }
}

function extractEmailText(payload) {
  if (!payload) return '';
  let out = payload.body?.data ? decodeBase64Url(payload.body.data) : '';
  if (Array.isArray(payload.parts)) {
    out += '\n' + payload.parts.map(extractEmailText).join('\n');
  }
  return out;
}

function extractOtp(text) {
  const clean = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const near = clean.match(/(?:otp|code|verification|login)[^0-9]{0,30}\b(\d{4,8})\b/i);
  if (near?.[1]) return near[1];
  const six = clean.match(/\b(\d{6})\b/);
  return six?.[1] || null;
}

app.get('/api/auth/google/otp', async (req, res) => {
  const session = getGoogleSession(req);
  if (!session) {
    clearGoogleSessionCookie(req, res);
    return res.status(401).json({
      found: false,
      needsReconnect: true,
      error: 'Google session expired. Click Continue with Google to reconnect.',
    });
  }

  const sinceMs = Number(req.query.since || '0');
  const excludeRaw = typeof req.query.exclude === 'string' ? req.query.exclude : '';
  const excludedOtps = new Set(
    excludeRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );

  try {
    const token = await refreshGoogleTokenIfNeeded(session, req, res);
    if (!token) {
      clearGoogleSessionCookie(req, res);
      return res.status(401).json({
        found: false,
        needsReconnect: true,
        error: 'Google session expired. Click Continue with Google to reconnect.',
      });
    }

    const q = '(cybervidya OR "One Time Password" OR OTP) newer_than:1d';
    const listRes = await axios.get('https://gmail.googleapis.com/gmail/v1/users/me/messages', {
      params: { q, maxResults: 5 },
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10000,
    });

    const messages = listRes.data?.messages || [];
    const candidates = [];

    for (const msg of messages) {
      const msgRes = await axios.get(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}`,
        {
          params: { format: 'full' },
          headers: { Authorization: `Bearer ${token}` },
          timeout: 10000,
        }
      );

      const internalDate = Number(msgRes.data?.internalDate || '0');
      // Only consider emails received around/after this login attempt (5s clock-skew margin)
      if (sinceMs > 0 && internalDate > 0 && internalDate < sinceMs - 5_000) {
        continue;
      }

      const body = `${msgRes.data?.snippet || ''} ${extractEmailText(msgRes.data?.payload)}`;
      const otp = extractOtp(body);
      if (otp && !excludedOtps.has(otp)) {
        candidates.push({ otp, internalDate });
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.internalDate - a.internalDate);
      return res.json({ found: true, otp: candidates[0].otp });
    }

    res.json({ found: false });
  } catch (err) {
    const status = err?.response?.status || 500;
    const errBody = err?.response?.data;
    console.log('[GMAIL OTP ERR]', errBody || err.message);
    if (status === 401 || status === 400) {
      clearGoogleSessionCookie(req, res);
      return res.status(401).json({
        found: false,
        needsReconnect: true,
        error: 'Google authorization expired. Reconnect Continue with Google.',
      });
    }
    res.status(status).json({ found: false, error: 'Failed to read Gmail OTP' });
  }
});

// --- CyberVidya Auth & Proxy ---

app.post('/api/auth/login', async (req, res) => {
  const { userName, password } = req.body || {};
  if (!userName || !password) {
    return res.status(400).json({ message: 'Username and password are required.' });
  }

  try {
    const payload = {
      userName: encryptCredential(userName),
      password: encryptCredential(password),
      device: 'WEB',
      version: null,
      reCaptchaToken: null,
    };

    const response = await axios.post(`${CYBERVIDYA_BASE}/auth/encrypt/login`, payload, {
      headers: {
        ...BROWSER_HEADERS,
        'Content-Type': 'application/json',
      },
      timeout: 15000,
    });

    const d = response.data?.data || {};
    console.log(
      `[AUTH LOGIN] status=${response.status} tfa=${Boolean(d.tfaEnable)} hasToken=${Boolean(d.token || response.data?.token)} uid=${d.id || 'none'}`
    );

    const setCookie = response.headers['set-cookie'];
    if (Array.isArray(setCookie) && setCookie.length > 0) {
      const cookieHeader = setCookie.map((c) => c.split(';')[0]).join('; ');
      res.setHeader('x-cyber-cookie', cookieHeader);
    }

    res.status(response.status).json(response.data);
  } catch (err) {
    const status = err.response?.status || 502;
    const data = err.response?.data || { message: err.message || 'Login request failed' };
    console.log(
      `[AUTH LOGIN ERR] status=${status} userLen=${userName.length} digitsOnly=${/^\d+$/.test(userName)} hasAt=${userName.includes('@')} body=${JSON.stringify(data)}`
    );
    res.status(status).json(data);
  }
});

app.post('/api/auth/verify-otp', async (req, res) => {
  const { otp, transactionId, cookie } = req.body || {};
  if (!otp) {
    return res.status(400).json({ message: 'OTP is required.' });
  }

  try {
    const payload = {
      otp,
      transactionId: transactionId || '',
      device: 'WEB',
      version: null,
    };

    const headers = {
      ...BROWSER_HEADERS,
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    };

    const response = await axios.post(`${CYBERVIDYA_BASE}/auth/verify/otp`, payload, {
      headers,
      timeout: 15000,
    });

    console.log(`[AUTH OTP] status=${response.status} hasToken=${Boolean(response.data?.data?.token || response.data?.token)}`);
    res.status(response.status).json(response.data);
  } catch (err) {
    const status = err.response?.status || 502;
    const data = err.response?.data || { message: err.message || 'OTP verification failed' };
    console.log(`[AUTH OTP ERR] status=${status} body=${JSON.stringify(data)}`);
    res.status(status).json(data);
  }
});

app.post('/api/auth/regenerate-otp', async (req, res) => {
  const { transactionId } = req.body || {};
  try {
    const response = await axios.post(
      `${CYBERVIDYA_BASE}/auth/regenerateOTP`,
      { transactionId: transactionId || '' },
      {
        headers: {
          ...BROWSER_HEADERS,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      }
    );
    res.status(response.status).json(response.data);
  } catch (err) {
    const status = err.response?.status || 502;
    res.status(status).json(err.response?.data || { message: err.message || 'Failed to resend OTP' });
  }
});

app.get('/api/profile-photo', async (req, res) => {
  const token = req.headers.authorization;
  const uid = req.headers.uid;
  const photoUrl = req.query.url;

  if (!token || typeof photoUrl !== 'string' || !photoUrl.startsWith('https://kiet.cybervidya.net/')) {
    return res.status(400).json({ message: 'Invalid photo request' });
  }

  try {
    const response = await axios.get(photoUrl, {
      responseType: 'arraybuffer',
      headers: {
        ...BROWSER_HEADERS,
        Authorization: token,
        ...(uid ? { UID: String(uid) } : {}),
      },
      timeout: 15000,
    });

    res.setHeader('Content-Type', response.headers['content-type'] || 'image/jpeg');
    res.send(Buffer.from(response.data));
  } catch (err) {
    res.status(err.response?.status || 500).json({ message: 'Failed to load profile photo' });
  }
});

app.get('/api/hall-ticket/download/:id', async (req, res) => {
  const token = req.headers.authorization;
  const uid = req.headers.uid;
  const { id } = req.params;
  const title = typeof req.query.title === 'string' ? req.query.title : `HallTicket_${id}`;
  const safeName = title.replace(/[^a-zA-Z0-9_-]/g, '_') + '.pdf';

  if (!token) {
    return res.status(401).json({ message: 'Missing Authorization token' });
  }

  try {
    const response = await axios.get(
      `${CYBERVIDYA_BASE}/report/pdf/exam/student/hall-ticket/download/${encodeURIComponent(id)}`,
      {
        responseType: 'arraybuffer',
        headers: {
          ...BROWSER_HEADERS,
          Authorization: token,
          ...(uid ? { UID: String(uid) } : {}),
        },
        timeout: 20000,
      }
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(Buffer.from(response.data));
  } catch (err) {
    res.status(err.response?.status || 502).json({ message: 'Failed to download Hall Ticket PDF' });
  }
});

// --- FindMySeat Public Seating Plan Proxy ---

const FINDMYSEAT_BASE = 'https://findmyseat.duckdns.org';

app.get('/api/seating/exam-dates', async (_req, res) => {
  try {
    const response = await axios.get(`${FINDMYSEAT_BASE}/api/exam-dates`, {
      headers: { Accept: 'application/json' },
      timeout: 10000,
    });
    res.status(response.status).json(response.data);
  } catch (err) {
    const status = err.response?.status || 502;
    res.status(status).json({
      dates: [],
      error: err.message || 'FindMySeat server unreachable',
    });
  }
});

app.get('/api/seating/exams', async (_req, res) => {
  try {
    const response = await axios.get(`${FINDMYSEAT_BASE}/api/exams`, {
      headers: { Accept: 'application/json' },
      timeout: 10000,
    });
    res.status(response.status).json(response.data);
  } catch (err) {
    const status = err.response?.status || 502;
    res.status(status).json({
      exams: [],
      error: err.message || 'FindMySeat server unreachable',
    });
  }
});

app.post('/api/seating/search', async (req, res) => {
  const { roll_number, course, department, year_semester, exam_date, exam_id } = req.body || {};
  try {
    const response = await axios.post(
      `${FINDMYSEAT_BASE}/api/search`,
      {
        roll_number: String(roll_number || '').trim(),
        course: String(course || '').trim(),
        department: String(department || '').trim(),
        year_semester: String(year_semester || '').trim(),
        ...(exam_date ? { exam_date: String(exam_date).trim() } : { exam_id: exam_id ?? null }),
      },
      {
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        timeout: 12000,
        validateStatus: () => true,
      }
    );
    res.status(response.status).json(response.data);
  } catch (err) {
    const status = err.response?.status || 502;
    res.status(status).json({
      status: 'error',
      message: err.message || 'Could not reach FindMySeat server.',
    });
  }
});

app.all('/api/cybervidya/*', async (req, res) => {
  const token = req.headers.authorization;
  const uid = req.headers.uid;
  const targetPath = req.params[0];
  const queryIndex = req.originalUrl.indexOf('?');
  const queryString = queryIndex !== -1 ? req.originalUrl.slice(queryIndex) : '';
  const targetUrl = `${CYBERVIDYA_BASE}/${targetPath}${queryString}`;

  try {
    const headers = {
      ...BROWSER_HEADERS,
      ...(token ? { Authorization: token } : {}),
      ...(uid ? { UID: String(uid) } : {}),
    };

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      headers['Content-Type'] = 'application/json';
    }

    const response = await axios({
      method: req.method,
      url: targetUrl,
      headers,
      data: req.method !== 'GET' && req.method !== 'HEAD' ? req.body : undefined,
      timeout: 15000,
    });

    res.status(response.status).json(response.data);
  } catch (err) {
    const status = err.response?.status || 502;
    const data = err.response?.data || { message: err.message || 'Proxy error' };
    console.log(`[PROXY ERR] ${req.method} /${targetPath} -> ${status}`);
    res.status(status).json(data);
  }
});

// Serve static production build when running outside Vercel serverless
if (!process.env.VERCEL) {
  const distPath = path.join(__dirname, '..', 'dist');
  if (fs.existsSync(distPath)) {
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (!req.path.startsWith('/api')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(path.join(distPath, 'index.html'));
      }
    });
  }

  app.listen(PORT, () => {
    console.log(`KIET Deck proxy server listening on http://localhost:${PORT}`);
  });
}

export default app;
