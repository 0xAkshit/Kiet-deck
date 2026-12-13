import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MapPin,
  Smartphone,
  User,
  X,
} from 'lucide-react';
import { loginWithCredentials, resendLoginOtp, setDemoMode, verifyLoginOtp } from '../services/api';
import { FindSeatPanel } from './FindSeatPanel';

interface LoginViewProps {
  onAuthenticated: () => void;
  sessionNotice?: string;
  onOpenLegal?: (page: 'privacy' | 'terms') => void;
}

interface GoogleStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
}

export function LoginView({ onAuthenticated, sessionNotice, onOpenLegal }: LoginViewProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [maskEmail, setMaskEmail] = useState('');
  const [authCookie, setAuthCookie] = useState<string | undefined>(undefined);
  const [infoMsg, setInfoMsg] = useState('');
  const [otpRequestedAt, setOtpRequestedAt] = useState(0);

  const [googleStatus, setGoogleStatus] = useState<GoogleStatus>({
    configured: false,
    connected: false,
    email: null,
  });
  const [gmailPolling, setGmailPolling] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showSeatFinder, setShowSeatFinder] = useState(false);
  const submittingOtpRef = useRef(false);

  const loadGoogleStatus = useCallback(async () => {
    try {
      const res = await axios.get<GoogleStatus>('/api/auth/google/status');
      setGoogleStatus(res.data);
    } catch {
      // ignore if proxy unavailable
    }
  }, []);

  useEffect(() => {
    loadGoogleStatus();
    const params = new URLSearchParams(window.location.search);
    if (params.get('google') === 'connected') {
      setInfoMsg('KIET Google account connected. Sign in below to auto-fetch OTP.');
      window.history.replaceState({}, '', '/');
    } else if (params.get('google_error')) {
      setError('Google sign-in was cancelled or failed.');
      window.history.replaceState({}, '', '/');
    }
  }, [loadGoogleStatus]);

  const submitOtpCode = useCallback(
    async (code: string, txOverride?: string, cookieOverride?: string): Promise<boolean> => {
      const cleaned = code.trim();
      if (!cleaned || submittingOtpRef.current) return false;
      submittingOtpRef.current = true;
      setError('');
      setLoading(true);
      try {
        await verifyLoginOtp(cleaned, txOverride ?? transactionId, cookieOverride ?? authCookie);
        onAuthenticated();
        return true;
      } catch (err: any) {
        if (err?.response?.status === 403) {
          setError(
            'CyberVidya is blocking cloud server logins (403). Use the KIET Deck Android App (direct phone connection) or Find Exam Seat below.'
          );
        } else {
          const msg =
            err?.response?.data?.error?.reason ||
            err?.response?.data?.message ||
            err?.message ||
            'OTP verification failed.';
          setError(String(msg));
        }
        return false;
      } finally {
        setLoading(false);
        submittingOtpRef.current = false;
      }
    },
    [authCookie, onAuthenticated, transactionId]
  );

  const pollBackendForOtp = useCallback(
    async (sinceMs: number, txOverride?: string, cookieOverride?: string) => {
      setGmailPolling(true);
      setInfoMsg('Waiting 3s for new CyberVidya OTP email...');
      const triedOtps = new Set<string>();
      const deadline = Date.now() + 45_000;

      // Wait 3s first so the newly generated OTP arrives in Gmail instead of reading any older email
      await new Promise((r) => setTimeout(r, 3000));

      while (Date.now() < deadline) {
        try {
          setInfoMsg('Checking KIET Gmail for new OTP...');
          const res = await axios.get<{ found: boolean; otp?: string }>('/api/auth/google/otp', {
            params: {
              since: sinceMs,
              exclude: Array.from(triedOtps).join(','),
            },
          });
          if (res.data?.found && res.data.otp) {
            const candidate = res.data.otp;
            triedOtps.add(candidate);
            setOtp(candidate);
            setInfoMsg(`OTP ${candidate} fetched. Verifying...`);
            const ok = await submitOtpCode(candidate, txOverride, cookieOverride);
            if (ok) {
              setGmailPolling(false);
              return;
            }
            // If CyberVidya rejected an older OTP, keep polling after 3s for the newer email
            setInfoMsg('Waiting 3s for newer OTP email...');
          }
        } catch (err: any) {
          setGmailPolling(false);
          if (err?.response?.status === 401 || err?.response?.data?.needsReconnect) {
            loadGoogleStatus();
          }
          setInfoMsg(
            err?.response?.data?.error || 'Could not read Gmail OTP automatically. Paste it below.'
          );
          return;
        }
        await new Promise((r) => setTimeout(r, 3000));
      }

      setGmailPolling(false);
      setInfoMsg('No new OTP email arrived within 45s. Please enter or paste it manually.');
    },
    [loadGoogleStatus, submitOtpCode]
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Enter your CyberVidya username and password.');
      return;
    }

    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const now = Date.now();
      const result = await loginWithCredentials(username.trim(), password);
      if (result.requiresOtp) {
        const tx = result.transactionId || '';
        setTransactionId(tx);
        setMaskEmail(result.maskEmail || '');
        setAuthCookie(result.cookie);
        setOtpRequestedAt(now);
        if (result.message) setInfoMsg(result.message);
        setOtpStep(true);
        if (googleStatus.connected) {
          pollBackendForOtp(now, tx, result.cookie);
        }
      } else if (result.token) {
        onAuthenticated();
      }
    } catch (err: any) {
      if (err?.response?.status === 403) {
        setError(
          'CyberVidya is blocking cloud server logins (403). Use the KIET Deck Android App (direct phone connection) or Find Exam Seat below.'
        );
      } else {
        const msg =
          err?.response?.data?.error?.reason ||
          err?.response?.data?.message ||
          err?.message ||
          'Sign-in failed. Verify your credentials or open sample student data.';
        setError(String(msg));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otp.trim()) {
      setError('Enter the OTP sent by CyberVidya.');
      return;
    }
    await submitOtpCode(otp);
  };

  const handleOtpInput = (val: string) => {
    const digitsOnly = val.replace(/\D/g, '').slice(0, 6);
    setOtp(digitsOnly);
    if (digitsOnly.length === 6) {
      submitOtpCode(digitsOnly);
    }
  };

  const tryPasteOtp = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      const match = text.match(/\b(\d{6})\b/);
      if (match?.[1]) {
        setOtp(match[1]);
        submitOtpCode(match[1]);
      }
    } catch {
      // Clipboard permission not granted
    }
  }, [submitOtpCode]);

  useEffect(() => {
    if (!otpStep) return;
    const onFocus = () => {
      if (!otp) tryPasteOtp();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [otpStep, otp, tryPasteOtp]);

  const handleContinueWithGoogle = () => {
    if (!googleStatus.configured) {
      setError('Google OAuth is not configured on the server yet (add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET to .env).');
      return;
    }
    window.location.href = '/api/auth/google/start';
  };

  const handleDisconnectGoogle = async () => {
    await axios.post('/api/auth/google/disconnect');
    loadGoogleStatus();
  };

  const handleResendOtp = async () => {
    if (!transactionId) return;
    setError('');
    try {
      const now = Date.now();
      setOtpRequestedAt(now);
      const msg = await resendLoginOtp(transactionId);
      setInfoMsg(msg);
      if (googleStatus.connected) {
        pollBackendForOtp(now);
      }
    } catch (err: any) {
      setError(err?.response?.data?.error?.reason || err?.message || 'Could not resend OTP.');
    }
  };

  const launchDemo = () => {
    setDemoMode(true);
    onAuthenticated();
  };

  return (
    <div className="login-canvas">
      <div className="view-enter" style={{ width: '100%', maxWidth: showSeatFinder ? 640 : 430 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <div className="brand-badge" style={{ width: 34, height: 34, fontSize: '0.84rem' }}>
              K/
            </div>
            <div>
              <div
                style={{
                  fontFamily: "'Outfit', sans-serif",
                  fontWeight: 700,
                  fontSize: '1.12rem',
                  letterSpacing: '-0.025em',
                }}
              >
                KIET Deck
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                kiet.cybervidya.net · Student Companion
              </div>
            </div>
          </div>

          <span className="badge badge-accent mono" style={{ fontSize: '0.68rem' }}>
            v1.0
          </span>
        </div>

        <div className="login-card">
          <div style={{ marginBottom: 20 }}>
            <h1 style={{ fontSize: '1.38rem', lineHeight: 1.2 }}>
              {otpStep ? 'Enter Verification OTP' : 'Sign in to CyberVidya'}
            </h1>
            <p style={{ color: 'var(--text-muted)', margin: '5px 0 0', fontSize: '0.84rem', lineHeight: 1.45 }}>
              {otpStep
                ? maskEmail
                  ? `Enter the 6-digit OTP sent to ${maskEmail}.`
                  : 'One-time code sent to your registered KIET email.'
                : 'Attendance ledger, today’s bunk advisor, timetable & results in one place.'}
            </p>
          </div>

          {(error || sessionNotice || infoMsg) && (
            <div
              className="view-enter"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: error ? 'var(--danger-soft)' : 'var(--warning-soft)',
                border: `1px solid ${error ? 'rgba(220, 38, 38, 0.25)' : 'rgba(217, 119, 6, 0.25)'}`,
                color: error ? 'var(--danger)' : 'var(--warning)',
                fontSize: '0.82rem',
                fontWeight: 500,
                marginBottom: 16,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              {gmailPolling && !error && <span className="live-dot" style={{ background: 'var(--warning)', flexShrink: 0 }} />}
              <span>{error || infoMsg || sessionNotice}</span>
            </div>
          )}

          {otpStep ? (
            <form onSubmit={handleOtpSubmit} style={{ display: 'grid', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                  <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>OTP Code</label>
                  <button
                    type="button"
                    onClick={tryPasteOtp}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--accent)',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: 0,
                    }}
                  >
                    <ClipboardPaste size={12} /> Paste OTP
                  </button>
                </div>
                <div style={{ position: 'relative' }}>
                  <KeyRound
                    size={15}
                    style={{ position: 'absolute', left: 11, top: 11, color: 'var(--text-muted)' }}
                  />
                  <input
                    className="input mono"
                    style={{ paddingLeft: 34, letterSpacing: '0.2em', fontWeight: 700 }}
                    placeholder="6-digit OTP"
                    value={otp}
                    onChange={(e) => handleOtpInput(e.target.value)}
                    autoFocus
                  />
                </div>
              </div>

              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? 'Verifying...' : 'Verify OTP'}
                <ArrowRight size={15} />
              </button>

              {googleStatus.connected ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => pollBackendForOtp(otpRequestedAt || Date.now())}
                  disabled={gmailPolling}
                >
                  {gmailPolling ? 'Checking KIET Gmail...' : 'Re-check KIET Gmail for OTP'}
                </button>
              ) : (
                <button type="button" className="btn btn-ghost" onClick={handleContinueWithGoogle}>
                  Continue with Google (Auto-OTP)
                </button>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                {transactionId && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ flex: 1 }}
                    onClick={handleResendOtp}
                  >
                    Resend OTP
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setOtpStep(false);
                    setOtp('');
                    setError('');
                    setInfoMsg('');
                    setGmailPolling(false);
                  }}
                >
                  Back
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleLogin} style={{ display: 'grid', gap: 12 }}>
              {/* Continue with Google for automatic backend OTP */}
              {googleStatus.connected ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 12px',
                    borderRadius: 6,
                    background: 'var(--safe-soft)',
                    color: 'var(--safe)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <CheckCircle2 size={14} /> {googleStatus.email} (Auto-OTP On)
                  </span>
                  <button
                    type="button"
                    onClick={handleDisconnectGoogle}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'inherit',
                      textDecoration: 'underline',
                      fontSize: '0.74rem',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    Change
                  </button>
                </div>
              ) : (
                <button type="button" className="btn btn-ghost" onClick={handleContinueWithGoogle}>
                  <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.9 3.4 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                  Continue with Google (Auto-OTP)
                </button>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: '0.72rem',
                  color: 'var(--text-muted)',
                  margin: '2px 0',
                }}
              >
                <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                CYBERVIDYA CREDENTIALS
                <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: 5 }}>
                  CyberVidya Username
                </label>
                <div style={{ position: 'relative' }}>
                  <User
                    size={15}
                    style={{ position: 'absolute', left: 11, top: 11, color: 'var(--text-muted)' }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: 34 }}
                    placeholder="Exact username used on kiet.cybervidya.net"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  Use the exact Login ID you enter on kiet.cybervidya.net (not University Roll No.).
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: 5 }}>
                  Password
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock
                    size={15}
                    style={{ position: 'absolute', left: 11, top: 11, color: 'var(--text-muted)' }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: 34, paddingRight: 36 }}
                    type={showPass ? 'text' : 'password'}
                    placeholder="CyberVidya password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: 7,
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: 4,
                    }}
                  >
                    {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="btn btn-primary" disabled={loading} style={{ marginTop: 4 }}>
                {loading ? 'Connecting...' : 'Sign In'}
                <ArrowRight size={15} />
              </button>
            </form>
          )}
        </div>

        <div
          style={{
            marginTop: 14,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
          }}
        >
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowSeatFinder((v) => !v)}
            style={{
              height: 40,
              fontSize: '0.82rem',
              borderColor: showSeatFinder ? 'var(--accent)' : undefined,
              background: showSeatFinder ? 'var(--accent-soft)' : undefined,
            }}
          >
            {showSeatFinder ? <X size={14} /> : <MapPin size={14} style={{ color: 'var(--accent)' }} />}
            {showSeatFinder ? 'Close Seat Finder' : 'Find Exam Seat'}
          </button>

          <a
            href="https://github.com/0xAkshit/Kiet-deck/releases/latest/download/KIET-Deck-latest.apk"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost"
            style={{
              height: 40,
              fontSize: '0.82rem',
              textDecoration: 'none',
            }}
          >
            <Smartphone size={14} style={{ color: 'var(--accent)' }} />
            Android APK
          </a>
        </div>

        {showSeatFinder && (
          <div style={{ marginTop: 14 }}>
            <FindSeatPanel />
          </div>
        )}

        <div
          style={{
            marginTop: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 4px',
            fontSize: '0.8rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>No credentials handy?</span>
          <button
            type="button"
            onClick={launchDemo}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--accent)',
              fontWeight: 600,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            Open with sample student data →
          </button>
        </div>

        <div
          style={{
            marginTop: 14,
            display: 'flex',
            justifyContent: 'center',
            gap: 14,
            fontSize: '0.74rem',
            color: 'var(--text-muted)',
          }}
        >
          <a
            href="/privacy"
            onClick={(e) => {
              if (onOpenLegal) {
                e.preventDefault();
                onOpenLegal('privacy');
              }
            }}
            style={{ color: 'inherit', textDecoration: 'none' }}
          >
            Privacy Policy
          </a>
          <span>·</span>
          <a
            href="/terms"
            onClick={(e) => {
              if (onOpenLegal) {
                e.preventDefault();
                onOpenLegal('terms');
              }
            }}
            style={{ color: 'inherit', textDecoration: 'none' }}
          >
            Terms of Service
          </a>
        </div>
      </div>
    </div>
  );
}
