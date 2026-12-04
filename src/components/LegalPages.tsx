interface LegalPageProps {
  mode: 'privacy' | 'terms';
  onBack: () => void;
}

export function LegalPage({ mode, onBack }: LegalPageProps) {
  const isPrivacy = mode === 'privacy';

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-canvas)', padding: '32px 16px' }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="brand-badge">K/</div>
            <span style={{ fontWeight: 700, fontSize: '1.05rem' }}>KIET Deck</span>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onBack}>
            ← Back to App
          </button>
        </div>

        <div className="panel" style={{ padding: 26, display: 'grid', gap: 14, lineHeight: 1.6 }}>
          <h1 style={{ fontSize: '1.4rem' }}>
            {isPrivacy ? 'Privacy Policy' : 'Terms of Service'}
          </h1>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Effective Date: December 2026 · KIET Deck Student Companion
          </div>

          {isPrivacy ? (
            <>
              <p>
                <strong>KIET Deck</strong> is an unofficial student companion interface for{' '}
                <code>kiet.cybervidya.net</code>. Your privacy and academic credentials are strictly protected:
              </p>
              <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8 }}>
                <li>
                  <strong>CyberVidya Credentials:</strong> Your username and password are encrypted and
                  forwarded directly to <code>kiet.cybervidya.net</code> to authenticate your session.
                  KIET Deck does not store or log your password.
                </li>
                <li>
                  <strong>Google Gmail Read-Only Access (Optional):</strong> If you choose{' '}
                  <em>Continue with Google (Auto-OTP)</em>, KIET Deck requests read-only access (
                  <code>gmail.readonly</code>) solely to locate your most recent CyberVidya login OTP email
                  during sign-in. Email contents are never stored, shared, sold, or used for advertising.
                </li>
                <li>
                  <strong>Local Browser Storage:</strong> Attendance snapshots, timetable cache, and
                  personal subject notes remain strictly in your browser’s <code>localStorage</code> and can
                  be cleared anytime by signing out.
                </li>
              </ul>
            </>
          ) : (
            <>
              <p>
                By using <strong>KIET Deck</strong>, you agree to the following terms:
              </p>
              <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8 }}>
                <li>
                  KIET Deck is an independent student utility and is not officially affiliated with KIET Group
                  of Institutions or CyberVidya.
                </li>
                <li>
                  Attendance projections, bunk calculators, and SGPA/CGPA simulations are informational tools;
                  always verify official eligibility on <code>kiet.cybervidya.net</code>.
                </li>
                <li>
                  Use this tool only with your own authorized student credentials and Google account.
                </li>
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
