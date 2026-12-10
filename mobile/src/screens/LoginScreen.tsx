import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FadeSlideView, LivePulseDot, ScalePressable } from '../components/MotionViews';
import { useResponsive } from '../hooks/useResponsive';
import {
  connectGoogleAccount,
  disconnectGoogleAccount,
  fetchGoogleOtp,
  getGoogleStatus,
  GoogleMobileStatus,
  loginWithCredentials,
  resendLoginOtp,
  setDemoMode,
  verifyLoginOtp,
} from '../services/api';
import { ACCENT_OPTIONS, useTheme } from '../theme/ThemeContext';

interface LoginScreenProps {
  onAuthenticated: () => void;
  sessionNotice?: string;
}

export function LoginScreen({ onAuthenticated, sessionNotice }: LoginScreenProps) {
  const { isDark, accent, colors, toggleDark, setAccent } = useTheme();
  const insets = useSafeAreaInsets();
  const { isNarrow, gutter } = useResponsive();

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

  const [googleStatus, setGoogleStatus] = useState<GoogleMobileStatus>({
    configured: true,
    connected: false,
    email: null,
  });
  const [gmailPolling, setGmailPolling] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submittingOtpRef = useRef(false);
  const pollingCancelRef = useRef(false);

  const refreshGoogleStatus = useCallback(async () => {
    const status = await getGoogleStatus();
    setGoogleStatus(status);
  }, []);

  useEffect(() => {
    refreshGoogleStatus();
    return () => {
      pollingCancelRef.current = true;
    };
  }, [refreshGoogleStatus]);

  const submitOtpCode = useCallback(
    async (code: string, txOverride?: string, cookieOverride?: string): Promise<boolean> => {
      const cleaned = code.trim();
      if (!cleaned || submittingOtpRef.current) return false;
      submittingOtpRef.current = true;
      setError('');
      setLoading(true);
      try {
        await verifyLoginOtp(cleaned, txOverride ?? transactionId, cookieOverride ?? authCookie);
        pollingCancelRef.current = true;
        onAuthenticated();
        return true;
      } catch (err: any) {
        const msg =
          err?.response?.data?.error?.reason ||
          err?.response?.data?.message ||
          err?.message ||
          'OTP verification failed.';
        setError(String(msg));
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
      pollingCancelRef.current = false;
      setGmailPolling(true);
      setInfoMsg('Waiting 3s for new CyberVidya OTP email...');
      const triedOtps: string[] = [];
      const deadline = Date.now() + 45_000;

      await new Promise((r) => setTimeout(r, 3000));

      while (Date.now() < deadline && !pollingCancelRef.current) {
        try {
          setInfoMsg('Checking KIET Gmail for new OTP...');
          const res = await fetchGoogleOtp(sinceMs, triedOtps);
          if (pollingCancelRef.current) return;

          if (res?.found && res.otp) {
            triedOtps.push(res.otp);
            setOtp(res.otp);
            setInfoMsg(`OTP ${res.otp} fetched. Verifying...`);
            const ok = await submitOtpCode(res.otp, txOverride, cookieOverride);
            if (ok) {
              setGmailPolling(false);
              return;
            }
            setInfoMsg('Waiting 3s for newer OTP email...');
          } else if (res?.needsReconnect) {
            setGmailPolling(false);
            refreshGoogleStatus();
            setInfoMsg(res.error || 'Google session expired. Reconnect below.');
            return;
          }
        } catch (err: any) {
          setGmailPolling(false);
          if (err?.response?.status === 401 || err?.response?.data?.needsReconnect) {
            await disconnectGoogleAccount();
            refreshGoogleStatus();
          }
          setInfoMsg(
            err?.response?.data?.error || 'Could not read Gmail OTP automatically. Paste it below.'
          );
          return;
        }
        await new Promise((r) => setTimeout(r, 3000));
      }

      if (!pollingCancelRef.current) {
        setGmailPolling(false);
        setInfoMsg('No new OTP email arrived within 45s. Please paste or enter it manually.');
      }
    },
    [refreshGoogleStatus, submitOtpCode]
  );

  const handleLogin = async () => {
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
      const msg =
        err?.response?.data?.error?.reason ||
        err?.response?.data?.message ||
        err?.message ||
        'Sign-in failed. Verify your credentials or open sample student data.';
      setError(String(msg));
    } finally {
      setLoading(false);
    }
  };

  const handleOtpInput = (val: string) => {
    const digitsOnly = val.replace(/\D/g, '').slice(0, 6);
    setOtp(digitsOnly);
    if (digitsOnly.length === 6) {
      submitOtpCode(digitsOnly);
    }
  };

  const handlePasteOtp = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      const match = text.match(/\b(\d{6})\b/);
      if (match?.[1]) {
        setOtp(match[1]);
        submitOtpCode(match[1]);
      } else {
        setInfoMsg('Clipboard does not contain a 6-digit OTP.');
      }
    } catch {
      setInfoMsg('Unable to read clipboard.');
    }
  };

  const handleConnectGoogle = async () => {
    setError('');
    const res = await connectGoogleAccount();
    if (res.connected) {
      setGoogleStatus({ configured: true, connected: true, email: res.email });
      setInfoMsg('KIET Google account connected. Sign in below to auto-fetch OTP.');
    } else if (res.error) {
      setError(res.error);
    }
  };

  const handleDisconnectGoogle = async () => {
    await disconnectGoogleAccount();
    setGoogleStatus((prev) => ({ ...prev, connected: false, email: null }));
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

  const launchDemo = async () => {
    await setDemoMode(true);
    onAuthenticated();
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: colors.canvas }}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContainer,
          {
            paddingTop: Math.max(24, insets.top + 16),
            paddingBottom: Math.max(24, insets.bottom + 16),
            paddingHorizontal: gutter,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <FadeSlideView style={{ width: '100%', maxWidth: 440, alignSelf: 'center' }}>
          {/* Top Brand + Theme Controls */}
          <View style={styles.brandRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
              <View style={[styles.brandBadge, { backgroundColor: colors.accentBg }]}>
                <Text style={styles.brandBadgeText}>K/</Text>
              </View>
              <View>
                <Text style={{ fontSize: isNarrow ? 17 : 19, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.4 }}>
                  KIET Deck
                </Text>
                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                  Native CyberVidya Companion
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={[styles.accentBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                {ACCENT_OPTIONS.map((a) => (
                  <ScalePressable
                    key={a.id}
                    onPress={() => setAccent(a.id)}
                    style={[
                      styles.accentDot,
                      {
                        backgroundColor: isDark ? a.dark : a.light,
                        borderColor: accent === a.id ? colors.textPrimary : 'transparent',
                      },
                    ]}
                  >
                    <View />
                  </ScalePressable>
                ))}
              </View>

              <ScalePressable
                onPress={toggleDark}
                style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Feather name={isDark ? 'sun' : 'moon'} size={16} color={colors.textPrimary} />
              </ScalePressable>
            </View>
          </View>

          {/* Main Card */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderStrong,
              },
            ]}
          >
            <Text style={{ fontSize: isNarrow ? 20 : 22, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.4 }}>
              {otpStep ? 'Enter Verification OTP' : 'Sign in to CyberVidya'}
            </Text>
            <Text style={{ fontSize: 13.5, color: colors.textMuted, marginTop: 5, lineHeight: 19 }}>
              {otpStep
                ? maskEmail
                  ? `Enter the 6-digit OTP sent to ${maskEmail}.`
                  : 'One-time code sent to your registered KIET email.'
                : 'Attendance ledger, today’s bunk advisor, timetable & results synced natively.'}
            </Text>

            {(error || sessionNotice || infoMsg) ? (
              <View
                style={[
                  styles.alertBox,
                  {
                    backgroundColor: error ? colors.dangerSoft : colors.warningSoft,
                    borderColor: error ? colors.danger : colors.warning,
                  },
                ]}
              >
                {gmailPolling && !error ? <LivePulseDot color={colors.warning} /> : null}
                <Text
                  style={{
                    flex: 1,
                    fontSize: 12.5,
                    fontWeight: '600',
                    color: error ? colors.danger : colors.warning,
                  }}
                >
                  {error || infoMsg || sessionNotice}
                </Text>
              </View>
            ) : null}

            {otpStep ? (
              <View style={{ gap: 12, marginTop: 18 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.textSecondary }}>
                    6-Digit OTP
                  </Text>
                  <ScalePressable onPress={handlePasteOtp} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Feather name="clipboard" size={13} color={colors.accent} />
                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.accent }}>
                      Paste OTP
                    </Text>
                  </ScalePressable>
                </View>

                <View style={[styles.inputWrap, { backgroundColor: colors.elevated, borderColor: colors.borderStrong }]}>
                  <Feather name="key" size={16} color={colors.textMuted} />
                  <TextInput
                    value={otp}
                    onChangeText={handleOtpInput}
                    keyboardType="number-pad"
                    maxLength={6}
                    placeholder="••••••"
                    placeholderTextColor={colors.textMuted}
                    autoFocus
                    style={[
                      styles.input,
                      {
                        color: colors.textPrimary,
                        letterSpacing: 6,
                        fontWeight: '800',
                        fontSize: 18,
                      },
                    ]}
                  />
                </View>

                <ScalePressable
                  onPress={() => submitOtpCode(otp)}
                  disabled={loading}
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: colors.accentBg, opacity: loading ? 0.65 : 1 },
                  ]}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Text style={styles.primaryBtnText}>Verify OTP</Text>
                      <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
                    </>
                  )}
                </ScalePressable>

                {googleStatus.connected ? (
                  <ScalePressable
                    onPress={() => pollBackendForOtp(otpRequestedAt || Date.now())}
                    disabled={gmailPolling}
                    style={[styles.ghostBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
                  >
                    <Text style={{ fontSize: 13.5, fontWeight: '600', color: colors.textPrimary }}>
                      {gmailPolling ? 'Checking KIET Gmail...' : 'Re-check KIET Gmail for OTP'}
                    </Text>
                  </ScalePressable>
                ) : (
                  <ScalePressable
                    onPress={handleConnectGoogle}
                    style={[styles.ghostBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
                  >
                    <Text style={{ fontSize: 13.5, fontWeight: '600', color: colors.textPrimary }}>
                      Continue with Google (Auto-OTP)
                    </Text>
                  </ScalePressable>
                )}

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {transactionId ? (
                    <View style={{ flex: 1 }}>
                      <ScalePressable
                        onPress={handleResendOtp}
                        style={[styles.ghostBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
                      >
                        <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textPrimary }}>
                          Resend OTP
                        </Text>
                      </ScalePressable>
                    </View>
                  ) : null}
                  <View style={{ flex: 1 }}>
                    <ScalePressable
                      onPress={() => {
                        pollingCancelRef.current = true;
                        setOtpStep(false);
                        setOtp('');
                        setError('');
                        setInfoMsg('');
                        setGmailPolling(false);
                      }}
                      style={[styles.ghostBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textPrimary }}>
                        Back
                      </Text>
                    </ScalePressable>
                  </View>
                </View>
              </View>
            ) : (
              <View style={{ gap: 14, marginTop: 18 }}>
                {googleStatus.connected ? (
                  <View
                    style={[
                      styles.googleConnected,
                      { backgroundColor: colors.safeSoft, borderColor: colors.safe },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Ionicons name="checkmark-circle" size={16} color={colors.safe} />
                      <Text
                        numberOfLines={1}
                        style={{ fontSize: 12.5, fontWeight: '700', color: colors.safe, flex: 1 }}
                      >
                        {googleStatus.email} (Auto-OTP)
                      </Text>
                    </View>
                    <ScalePressable onPress={handleDisconnectGoogle}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.safe, textDecorationLine: 'underline' }}>
                        Change
                      </Text>
                    </ScalePressable>
                  </View>
                ) : (
                  <ScalePressable
                    onPress={handleConnectGoogle}
                    style={[styles.ghostBtn, { backgroundColor: colors.elevated, borderColor: colors.borderStrong }]}
                  >
                    <Ionicons name="logo-google" size={15} color="#EA4335" />
                    <Text style={{ fontSize: 13.5, fontWeight: '700', color: colors.textPrimary }}>
                      Continue with Google (Auto-OTP)
                    </Text>
                  </ScalePressable>
                )}

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textMuted, letterSpacing: 0.7 }}>
                    CYBERVIDYA CREDENTIALS
                  </Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.textSecondary }}>
                    CyberVidya Username
                  </Text>
                  <View style={[styles.inputWrap, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
                    <Feather name="user" size={16} color={colors.textMuted} />
                    <TextInput
                      value={username}
                      onChangeText={setUsername}
                      placeholder="Exact Login ID on kiet.cybervidya.net"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[styles.input, { color: colors.textPrimary }]}
                    />
                  </View>
                  <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                    Use exact CyberVidya Login ID (not University Roll No.).
                  </Text>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.textSecondary }}>
                    Password
                  </Text>
                  <View style={[styles.inputWrap, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
                    <Feather name="lock" size={16} color={colors.textMuted} />
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      placeholder="CyberVidya password"
                      placeholderTextColor={colors.textMuted}
                      secureTextEntry={!showPass}
                      autoCapitalize="none"
                      style={[styles.input, { color: colors.textPrimary }]}
                    />
                    <ScalePressable onPress={() => setShowPass(!showPass)} style={{ padding: 4 }}>
                      <Feather name={showPass ? 'eye-off' : 'eye'} size={16} color={colors.textMuted} />
                    </ScalePressable>
                  </View>
                </View>

                <ScalePressable
                  onPress={handleLogin}
                  disabled={loading}
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: colors.accentBg, opacity: loading ? 0.65 : 1, marginTop: 2 },
                  ]}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Text style={styles.primaryBtnText}>Sign In</Text>
                      <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
                    </>
                  )}
                </ScalePressable>
              </View>
            )}
          </View>

          {/* Demo Shortcut */}
          <View style={styles.demoFooter}>
            <Text style={{ fontSize: 13, color: colors.textMuted }}>No credentials handy?</Text>
            <ScalePressable onPress={launchDemo}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.accent }}>
                Open sample student data →
              </Text>
            </ScalePressable>
          </View>
        </FadeSlideView>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scrollContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  brandBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandBadgeText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  accentBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  accentDot: {
    width: 14,
    height: 14,
    borderRadius: 99,
    borderWidth: 2,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 22,
  },
  alertBox: {
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  googleConnected: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 0,
  },
  primaryBtn: {
    height: 46,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  ghostBtn: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  demoFooter: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    flexWrap: 'wrap',
    gap: 8,
  },
});
