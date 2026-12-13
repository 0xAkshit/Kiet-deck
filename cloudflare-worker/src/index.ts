const CYBERVIDYA_ORIGIN = 'https://kiet.cybervidya.net';
const CYBERVIDYA_BASE = `${CYBERVIDYA_ORIGIN}/api`;

const AES_KEY_B64 = 'NPdLWA5w7yFQhPeUuKmO/A==';
const AES_IV_B64 = 'bV5V6nK4phvQG9ZhkAjugQ==';

const UPSTREAM_HEADERS: Record<string, string> = {
  Accept: 'application/json, text/plain, */*',
  Origin: CYBERVIDYA_ORIGIN,
  Referer: `${CYBERVIDYA_ORIGIN}/`,
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'sec-ch-ua-platform': '"Windows"',
  'Sec-Fetch-Site': 'same-origin',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Dest': 'empty',
};

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

async function encryptCredential(plainText: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    base64ToBytes(AES_KEY_B64),
    { name: 'AES-CBC' },
    false,
    ['encrypt']
  );
  const encoded = new TextEncoder().encode(plainText);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-CBC', iv: base64ToBytes(AES_IV_B64) },
    key,
    encoded
  );
  return bytesToBase64(new Uint8Array(cipherBuf));
}

function resolveCorsOrigin(requestOrigin: string | null, allowedCsv?: string): string {
  if (!requestOrigin) return '*';
  const configured = (allowedCsv || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (
    configured.includes(requestOrigin) ||
    /^https:\/\/kiet-deck(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(requestOrigin) ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(requestOrigin)
  ) {
    return requestOrigin;
  }
  return configured[0] || 'https://kiet-deck.vercel.app';
}

function buildCorsHeaders(request: Request, env: Env): Headers {
  const origin = resolveCorsOrigin(request.headers.get('Origin'), env.ALLOWED_ORIGINS);
  const headers = new Headers();
  headers.set('Access-Control-Allow-Origin', origin);
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, UID, X-Requested-With');
  headers.set('Access-Control-Expose-Headers', 'X-Cyber-Cookie');
  headers.set('Vary', 'Origin');
  return headers;
}

function jsonResponse(
  request: Request,
  env: Env,
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  const headers = buildCorsHeaders(request, env);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function streamUpstreamResponse(
  request: Request,
  env: Env,
  upstream: Response,
  overrideContentType?: string,
  extraHeaders?: Record<string, string>
): Response {
  const headers = buildCorsHeaders(request, env);
  const ct = overrideContentType || upstream.headers.get('content-type');
  if (ct) headers.set('Content-Type', ct);
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

function extractSetCookieHeader(upstreamHeaders: Headers): string | null {
  const anyHeaders = upstreamHeaders as Headers & { getSetCookie?: () => string[] };
  if (typeof anyHeaders.getSetCookie === 'function') {
    const list = anyHeaders.getSetCookie();
    if (list.length > 0) {
      return list.map((c) => c.split(';')[0].trim()).join('; ');
    }
  }
  const single = upstreamHeaders.get('set-cookie');
  if (!single) return null;
  return single
    .split(/,(?=\s*[^;]+=[^;]+)/)
    .map((c) => c.split(';')[0].trim())
    .join('; ');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request, env) });
    }

    if (pathname === '/api/health') {
      return jsonResponse(request, env, { ok: true, service: 'KIET Deck Cloudflare Worker Proxy' });
    }

    try {
      if (pathname === '/api/auth/login' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as {
          userName?: string;
          password?: string;
        };
        if (!body.userName || !body.password) {
          return jsonResponse(request, env, { message: 'Username and password are required.' }, 400);
        }

        const payload = {
          userName: await encryptCredential(body.userName),
          password: await encryptCredential(body.password),
          device: 'WEB',
          version: null,
          reCaptchaToken: null,
        };

        const upstream = await fetch(`${CYBERVIDYA_BASE}/auth/encrypt/login`, {
          method: 'POST',
          headers: { ...UPSTREAM_HEADERS, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const cookieHeader = extractSetCookieHeader(upstream.headers);
        console.log(
          JSON.stringify({
            event: 'cybervidya_login',
            status: upstream.status,
            hasCookie: Boolean(cookieHeader),
          })
        );

        return streamUpstreamResponse(
          request,
          env,
          upstream,
          'application/json; charset=utf-8',
          cookieHeader ? { 'X-Cyber-Cookie': cookieHeader } : undefined
        );
      }

      if (pathname === '/api/auth/verify-otp' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as {
          otp?: string;
          transactionId?: string;
          cookie?: string;
        };
        if (!body.otp) {
          return jsonResponse(request, env, { message: 'OTP is required.' }, 400);
        }

        const headers: Record<string, string> = {
          ...UPSTREAM_HEADERS,
          'Content-Type': 'application/json',
        };
        if (body.cookie) headers.Cookie = body.cookie;

        const upstream = await fetch(`${CYBERVIDYA_BASE}/auth/verify/otp`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            otp: body.otp,
            transactionId: body.transactionId || '',
            device: 'WEB',
            version: null,
          }),
        });

        console.log(JSON.stringify({ event: 'cybervidya_verify_otp', status: upstream.status }));
        return streamUpstreamResponse(request, env, upstream);
      }

      if (pathname === '/api/auth/regenerate-otp' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { transactionId?: string };
        const upstream = await fetch(`${CYBERVIDYA_BASE}/auth/regenerateOTP`, {
          method: 'POST',
          headers: { ...UPSTREAM_HEADERS, 'Content-Type': 'application/json' },
          body: JSON.stringify({ transactionId: body.transactionId || '' }),
        });
        return streamUpstreamResponse(request, env, upstream);
      }

      if (pathname === '/api/profile-photo' && request.method === 'GET') {
        const token = request.headers.get('authorization');
        const uid = request.headers.get('uid');
        const photoUrl = url.searchParams.get('url');

        if (!token || !photoUrl || !photoUrl.startsWith(`${CYBERVIDYA_ORIGIN}/`)) {
          return jsonResponse(request, env, { message: 'Invalid photo request' }, 400);
        }

        const headers: Record<string, string> = {
          ...UPSTREAM_HEADERS,
          Authorization: token,
        };
        if (uid) headers.UID = uid;

        const upstream = await fetch(photoUrl, { method: 'GET', headers });
        return streamUpstreamResponse(request, env, upstream);
      }

      if (pathname.startsWith('/api/hall-ticket/download/') && request.method === 'GET') {
        const token = request.headers.get('authorization');
        const uid = request.headers.get('uid');
        const id = pathname.slice('/api/hall-ticket/download/'.length);
        const title = url.searchParams.get('title') || `HallTicket_${id}`;
        const safeName = title.replace(/[^a-zA-Z0-9_-]/g, '_') + '.pdf';

        if (!token || !id) {
          return jsonResponse(request, env, { message: 'Missing Authorization token' }, 401);
        }

        const headers: Record<string, string> = {
          ...UPSTREAM_HEADERS,
          Authorization: token,
        };
        if (uid) headers.UID = uid;

        const upstream = await fetch(
          `${CYBERVIDYA_BASE}/report/pdf/exam/student/hall-ticket/download/${encodeURIComponent(id)}`,
          { method: 'GET', headers }
        );
        return streamUpstreamResponse(request, env, upstream, 'application/pdf', {
          'Content-Disposition': `attachment; filename="${safeName}"`,
        });
      }

      if (pathname.startsWith('/api/cybervidya/')) {
        const token = request.headers.get('authorization');
        const uid = request.headers.get('uid');
        const targetPath = pathname.slice('/api/cybervidya/'.length);
        const targetUrl = `${CYBERVIDYA_BASE}/${targetPath}${url.search}`;

        const headers: Record<string, string> = { ...UPSTREAM_HEADERS };
        if (token) headers.Authorization = token;
        if (uid) headers.UID = uid;
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          headers['Content-Type'] = 'application/json';
        }

        const upstream = await fetch(targetUrl, {
          method: request.method,
          headers,
          body: request.method !== 'GET' && request.method !== 'HEAD' ? request.body : undefined,
        });

        console.log(
          JSON.stringify({
            event: 'cybervidya_proxy',
            method: request.method,
            path: targetPath,
            status: upstream.status,
          })
        );
        return streamUpstreamResponse(request, env, upstream);
      }

      return jsonResponse(request, env, { message: 'Not found' }, 404);
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'worker_error',
          path: pathname,
          error: err instanceof Error ? err.message : String(err),
        })
      );
      return jsonResponse(
        request,
        env,
        { message: err instanceof Error ? err.message : 'Proxy error' },
        502
      );
    }
  },
} satisfies ExportedHandler<Env>;
