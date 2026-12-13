import {
  GoogleSignin,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import CryptoJS from 'crypto-js';
import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import {
  DashboardAttendance,
  ExamSchedule,
  ExamScoreResponse,
  ExamSession,
  FindSeatSearchResponse,
  HallTicketOption,
  Lecture,
  LoginResult,
  RegisteredCourse,
  StudentProfile,
  TimetableEvent,
  UserDetails,
} from '../types';
import {
  DEMO_COURSES,
  DEMO_DASHBOARD,
  DEMO_EXAM_SCORE,
  DEMO_HALL_TICKETS,
  DEMO_PROFILE,
  DEMO_SESSIONS,
  DEMO_USER_DETAILS,
  getDemoExamSchedule,
  getDemoLectures,
  getDemoWeeklySchedule,
} from './demoData';

export const API_BASE =
  process.env.EXPO_PUBLIC_API_URL || 'https://kiet-deck.vercel.app';

const CYBERVIDYA_ORIGIN = 'https://kiet.cybervidya.net';
const CYBERVIDYA_BASE = `${CYBERVIDYA_ORIGIN}/api`;

const CYBERVIDYA_HEADERS = {
  Accept: 'application/json, text/plain, */*',
  Origin: CYBERVIDYA_ORIGIN,
  Referer: `${CYBERVIDYA_ORIGIN}/`,
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
};

const AES_KEY = CryptoJS.enc.Base64.parse('NPdLWA5w7yFQhPeUuKmO/A==');
const AES_IV = CryptoJS.enc.Base64.parse('bV5V6nK4phvQG9ZhkAjugQ==');

function encryptCredential(plainText: string): string {
  return CryptoJS.AES.encrypt(plainText, AES_KEY, {
    iv: AES_IV,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  }).toString();
}

const TOKEN_KEY = 'cp_auth_token';
const UID_KEY = 'cp_auth_uid';
const DEMO_KEY = 'cp_demo_mode';
const GOOGLE_SESSION_KEY = 'kd_mobile_gsid';
const GOOGLE_EMAIL_KEY = 'kd_mobile_gemail';
const CACHE_PREFIX = 'cp_cache_';

let memToken: string | null = null;
let memUid: string | null = null;
let memDemo = false;
let memGoogleSession: string | null = null;
let memGoogleEmail: string | null = null;
let lastLoginAt = 0;
let usingCachedSnapshot = false;

export interface GoogleMobileStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
  webClientId?: string | null;
}

export async function initializeSession(): Promise<{
  authenticated: boolean;
  demo: boolean;
}> {
  const [tok, uid, demo, gsid, gemail] = await Promise.all([
    SecureStore.getItemAsync(TOKEN_KEY),
    SecureStore.getItemAsync(UID_KEY),
    AsyncStorage.getItem(DEMO_KEY),
    SecureStore.getItemAsync(GOOGLE_SESSION_KEY),
    SecureStore.getItemAsync(GOOGLE_EMAIL_KEY),
  ]);
  memToken = tok;
  memUid = uid;
  memDemo = demo === 'true';
  memGoogleSession = gsid;
  memGoogleEmail = gemail;
  return {
    authenticated: Boolean(memToken || memDemo),
    demo: memDemo,
  };
}

export function isUsingCachedSnapshot(): boolean {
  return usingCachedSnapshot;
}

export function isDemoMode(): boolean {
  return memDemo;
}

export function getAuthToken(): string | null {
  return memToken;
}

export function getAuthUid(): string | null {
  return memUid;
}

export function getProfilePhotoRequest(photoUrl?: string): {
  uri: string;
  headers?: Record<string, string>;
} | null {
  if (memDemo || !photoUrl || !memToken) return null;
  const resolvedUrl = photoUrl.startsWith('http')
    ? photoUrl
    : `${CYBERVIDYA_ORIGIN}${photoUrl.startsWith('/') ? '' : '/'}${photoUrl}`;
  return {
    uri: resolvedUrl,
    headers: {
      ...CYBERVIDYA_HEADERS,
      Authorization: memToken,
      ...(memUid ? { UID: memUid } : {}),
    },
  };
}

export async function setDemoMode(enabled: boolean): Promise<void> {
  memDemo = enabled;
  if (enabled) {
    await AsyncStorage.setItem(DEMO_KEY, 'true');
  } else {
    await AsyncStorage.removeItem(DEMO_KEY);
  }
}

export function normalizeToken(raw: string, prefix = 'GlobalEducation '): string {
  let clean = raw.trim();
  if (clean.startsWith('"') && clean.endsWith('"')) {
    try {
      clean = JSON.parse(clean);
    } catch {
      // ignore
    }
  }
  if (clean.startsWith('GlobalEducation') || clean.startsWith('Bearer ')) {
    return clean;
  }
  return `${prefix}${clean}`;
}

export async function saveAuthToken(
  raw: string,
  prefix = 'GlobalEducation ',
  uid?: string | number | null
): Promise<string> {
  const normalized = normalizeToken(raw, prefix);
  memToken = normalized;
  await SecureStore.setItemAsync(TOKEN_KEY, normalized);
  if (uid !== undefined && uid !== null && String(uid).trim() !== '') {
    memUid = String(uid);
    await SecureStore.setItemAsync(UID_KEY, memUid);
  }
  usingCachedSnapshot = false;
  lastLoginAt = Date.now();
  return normalized;
}

export async function clearSession(): Promise<void> {
  memToken = null;
  memUid = null;
  memDemo = false;
  usingCachedSnapshot = false;
  await Promise.all([
    SecureStore.deleteItemAsync(TOKEN_KEY),
    SecureStore.deleteItemAsync(UID_KEY),
    AsyncStorage.removeItem(DEMO_KEY),
  ]);
  const keys = await AsyncStorage.getAllKeys();
  const cacheKeys = keys.filter((k) => k.startsWith(CACHE_PREFIX));
  if (cacheKeys.length > 0) {
    await AsyncStorage.multiRemove(cacheKeys);
  }
}

async function writeCache(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // ignore storage quota
  }
}

async function readCache<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

type AuthErrorListener = () => void;
let authListeners: AuthErrorListener[] = [];

export function onAuthExpired(listener: AuthErrorListener): () => void {
  authListeners.push(listener);
  return () => {
    authListeners = authListeners.filter((l) => l !== listener);
  };
}

async function hasCoreCache(): Promise<boolean> {
  const [u, c] = await Promise.all([readCache('user_details'), readCache('courses')]);
  return Boolean(u && c);
}

async function emitAuthExpired() {
  if (lastLoginAt > 0 && Date.now() - lastLoginAt < 10000) return;
  if (await hasCoreCache()) {
    usingCachedSnapshot = true;
    return;
  }
  authListeners.forEach((l) => l());
}

const proxyClient = axios.create({
  baseURL: CYBERVIDYA_BASE,
  headers: CYBERVIDYA_HEADERS,
  timeout: 15000,
});

proxyClient.interceptors.request.use((config) => {
  if (memToken) config.headers.Authorization = memToken;
  if (memUid) config.headers.UID = memUid;
  return config;
});

proxyClient.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err?.response?.status;
    if (status === 401 || status === 403) {
      emitAuthExpired();
    }
    return Promise.reject(err);
  }
);

function extractToken(data: any): string | null {
  return (
    data?.token ||
    data?.id_token ||
    data?.data?.token ||
    data?.data?.id_token ||
    (typeof data?.data === 'string' && data.data.length > 20 ? data.data : null)
  );
}

// --- Google Auto-OTP for Native Mobile ---

export async function getGoogleStatus(): Promise<GoogleMobileStatus> {
  try {
    const res = await axios.get<GoogleMobileStatus>(`${API_BASE}/api/auth/google/status`, {
      headers: memGoogleSession ? { 'X-Google-Session': memGoogleSession } : undefined,
      timeout: 10000,
    });
    if (!res.data.connected && memGoogleSession) {
      await disconnectGoogleAccount();
    }
    return res.data;
  } catch {
    return {
      configured: true,
      connected: Boolean(memGoogleSession),
      email: memGoogleEmail,
    };
  }
}

export async function connectGoogleAccount(): Promise<{
  connected: boolean;
  email: string | null;
  error?: string;
}> {
  const status = await getGoogleStatus();
  const webClientId =
    status.webClientId ||
    '489863908731-ch5n83p7646gmbk7rl63lcpogvemfqo0.apps.googleusercontent.com';

  // 1) Try native Android Google Sign-In sheet first (no browser redirect or "Continue?" dialog)
  try {
    GoogleSignin.configure({
      webClientId,
      offlineAccess: true,
      forceCodeForRefreshToken: true,
      hostedDomain: 'kiet.edu',
      scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
    });
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    let response = await GoogleSignin.signIn();

    if (response.type === 'cancelled') {
      return { connected: false, email: null, error: 'Google sign-in was cancelled.' };
    }

    if (
      response.data &&
      !response.data.scopes?.includes('https://www.googleapis.com/auth/gmail.readonly')
    ) {
      const added = await GoogleSignin.addScopes({
        scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
      });
      if (added && added.type === 'success') {
        response = added;
      }
    }

    const serverAuthCode = response.type === 'success' ? response.data?.serverAuthCode : null;
    if (serverAuthCode) {
      const exchangeRes = await axios.post<{ ok: boolean; gsid: string; email: string }>(
        `${API_BASE}/api/auth/google/native`,
        { serverAuthCode },
        { timeout: 15000 }
      );
      const { gsid, email } = exchangeRes.data || {};
      if (gsid) {
        memGoogleSession = gsid;
        memGoogleEmail = email || response.data?.user?.email || 'KIET Gmail';
        await Promise.all([
          SecureStore.setItemAsync(GOOGLE_SESSION_KEY, memGoogleSession),
          SecureStore.setItemAsync(GOOGLE_EMAIL_KEY, memGoogleEmail),
        ]);
        return { connected: true, email: memGoogleEmail };
      }
    }
  } catch (err: any) {
    const code = err?.code;
    if (code === statusCodes.SIGN_IN_CANCELLED) {
      return { connected: false, email: null, error: 'Google sign-in was cancelled.' };
    }
    // If Android OAuth Client SHA-1 is not yet added (DEVELOPER_ERROR / code 10),
    // seamlessly fall back to Chrome Custom Tabs OAuth instead of failing.
    const isConfigMissing =
      String(code) === '10' ||
      String(code) === 'DEVELOPER_ERROR' ||
      String(err?.message || '').includes('DEVELOPER_ERROR');
    if (!isConfigMissing && code !== statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return {
        connected: false,
        email: null,
        error: err?.response?.data?.message || err?.message || 'Google sign-in failed.',
      };
    }
  }

  // 2) Browser fallback when Android OAuth SHA-1 isn't registered yet
  const redirectUrl = 'kietdeck://auth';
  const authUrl = `${API_BASE}/api/auth/google/start?platform=mobile`;
  const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);

  if (result.type !== 'success' || !result.url) {
    return { connected: false, email: null, error: 'Google sign-in was cancelled.' };
  }

  const queryPart = result.url.split('?')[1] || '';
  const params = new URLSearchParams(queryPart);
  const gerr = params.get('google_error');
  if (gerr) {
    return { connected: false, email: null, error: `Google sign-in failed (${gerr}).` };
  }

  const gsid = params.get('gsid');
  const email = params.get('email') || 'KIET Gmail';
  if (!gsid) {
    return { connected: false, email: null, error: 'Missing Google session token.' };
  }

  memGoogleSession = gsid;
  memGoogleEmail = email;
  await Promise.all([
    SecureStore.setItemAsync(GOOGLE_SESSION_KEY, gsid),
    SecureStore.setItemAsync(GOOGLE_EMAIL_KEY, email),
  ]);

  return { connected: true, email };
}

export async function disconnectGoogleAccount(): Promise<void> {
  memGoogleSession = null;
  memGoogleEmail = null;
  await Promise.all([
    SecureStore.deleteItemAsync(GOOGLE_SESSION_KEY),
    SecureStore.deleteItemAsync(GOOGLE_EMAIL_KEY),
    GoogleSignin.signOut().catch(() => {}),
  ]);
}

export async function fetchGoogleOtp(
  sinceMs: number,
  excludeOtps: string[]
): Promise<{ found: boolean; otp?: string; needsReconnect?: boolean; error?: string }> {
  if (!memGoogleSession) {
    return { found: false, needsReconnect: true, error: 'Google not connected.' };
  }
  const res = await axios.get<{ found: boolean; otp?: string }>(`${API_BASE}/api/auth/google/otp`, {
    params: {
      since: sinceMs,
      exclude: excludeOtps.join(','),
    },
    headers: { 'X-Google-Session': memGoogleSession },
    timeout: 12000,
  });

  const refreshed = res.headers['x-google-session'];
  if (typeof refreshed === 'string' && refreshed.trim()) {
    memGoogleSession = refreshed.trim();
    SecureStore.setItemAsync(GOOGLE_SESSION_KEY, memGoogleSession).catch(() => {});
  }

  return res.data;
}

// --- CyberVidya Auth ---

export async function loginWithCredentials(
  userName: string,
  password: string
): Promise<LoginResult> {
  const res = await axios.post(
    `${CYBERVIDYA_BASE}/auth/encrypt/login`,
    {
      userName: encryptCredential(userName),
      password: encryptCredential(password),
      device: 'WEB',
      version: null,
      reCaptchaToken: null,
    },
    {
      headers: {
        ...CYBERVIDYA_HEADERS,
        'Content-Type': 'application/json',
      },
      timeout: 15000,
    }
  );
  const payload = res.data;
  const inner = payload?.data;
  const rawSetCookie = res.headers['set-cookie'] as string[] | string | undefined;
  let cookie: string | undefined;
  if (Array.isArray(rawSetCookie) && rawSetCookie.length > 0) {
    cookie = rawSetCookie.map((c) => String(c).split(';')[0]).join('; ');
  } else if (typeof rawSetCookie === 'string' && rawSetCookie.trim()) {
    cookie = rawSetCookie
      .split(/,(?=\s*[^;]+=[^;]+)/)
      .map((c) => c.split(';')[0].trim())
      .join('; ');
  }

  if (inner?.tfaEnable || inner?.transactionId || payload?.transactionId) {
    return {
      requiresOtp: true,
      transactionId: inner?.transactionId || payload?.transactionId || '',
      maskEmail: inner?.maskEmail,
      cookie,
      message: payload?.message,
    };
  }

  const token = extractToken(payload);
  if (token) {
    const prefix = inner?.auth_pref || 'GlobalEducation ';
    const uid = inner?.id ?? inner?.hdr_uid ?? payload?.id;
    await saveAuthToken(token, prefix, uid);
    await setDemoMode(false);
    return { token };
  }

  if (typeof payload?.message === 'string' && payload.message.toLowerCase().includes('otp')) {
    return { requiresOtp: true, transactionId: '', cookie, message: payload.message };
  }

  throw new Error(
    payload?.error?.reason || payload?.message || 'Unexpected login response from CyberVidya.'
  );
}

export async function verifyLoginOtp(
  otp: string,
  transactionId: string,
  cookie?: string
): Promise<LoginResult> {
  const res = await axios.post(
    `${CYBERVIDYA_BASE}/auth/verify/otp`,
    {
      otp,
      transactionId: transactionId || '',
      device: 'WEB',
      version: null,
    },
    {
      headers: {
        ...CYBERVIDYA_HEADERS,
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      timeout: 15000,
    }
  );
  const payload = res.data;
  const inner = payload?.data;
  const token = extractToken(payload);
  if (!token) {
    throw new Error(payload?.error?.reason || payload?.message || 'Invalid OTP or missing token.');
  }
  const prefix = inner?.auth_pref || 'GlobalEducation ';
  const uid = inner?.id ?? inner?.hdr_uid ?? payload?.id;
  await saveAuthToken(token, prefix, uid);
  await setDemoMode(false);
  return { token };
}

export async function resendLoginOtp(transactionId: string): Promise<string> {
  const res = await axios.post(
    `${CYBERVIDYA_BASE}/auth/regenerateOTP`,
    { transactionId: transactionId || '' },
    {
      headers: {
        ...CYBERVIDYA_HEADERS,
        'Content-Type': 'application/json',
      },
      timeout: 15000,
    }
  );
  return res.data?.message || 'OTP resent.';
}

function formatYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export async function getUserDetails(): Promise<UserDetails> {
  if (memDemo) return DEMO_USER_DETAILS;
  try {
    const res = await proxyClient.get('/attendance/course/component/student');
    const data = res.data?.data;
    if (data) {
      await writeCache('user_details', data);
      return data;
    }
    throw new Error('No student details returned.');
  } catch (err) {
    const cached = await readCache<UserDetails>('user_details');
    if (cached) return cached;
    throw err;
  }
}

export async function getDashboardAttendance(): Promise<DashboardAttendance> {
  if (memDemo) return DEMO_DASHBOARD;
  try {
    const res = await proxyClient.get('/student/dashboard/attendance');
    const data = res.data?.data;
    if (data) {
      await writeCache('dashboard', data);
      return data;
    }
    throw new Error('Failed to load attendance summary.');
  } catch (err) {
    const cached = await readCache<DashboardAttendance>('dashboard');
    if (cached) return cached;
    throw err;
  }
}

export async function getRegisteredCourses(): Promise<RegisteredCourse[]> {
  if (memDemo) return DEMO_COURSES;
  try {
    const res = await proxyClient.get('/student/dashboard/registered-courses');
    const data = res.data?.data;
    if (data) {
      await writeCache('courses', data);
      return data;
    }
    throw new Error('Failed to load registered courses.');
  } catch (err) {
    const cached = await readCache<RegisteredCourse[]>('courses');
    if (cached) return cached;
    throw err;
  }
}

export async function getWeeklySchedule(): Promise<TimetableEvent[]> {
  if (memDemo) return getDemoWeeklySchedule();
  try {
    const start = new Date();
    const end = new Date();
    end.setDate(start.getDate() + 6);
    const res = await proxyClient.get(
      `/student/schedule/class?weekEndDate=${formatYMD(end)}&weekStartDate=${formatYMD(start)}`
    );
    const data = res.data?.data || [];
    await writeCache('schedule', data);
    return data;
  } catch {
    return (await readCache<TimetableEvent[]>('schedule')) || [];
  }
}

export async function getStudentProfile(): Promise<StudentProfile | null> {
  if (memDemo) return DEMO_PROFILE;
  try {
    const res = await proxyClient.get('/info/student/fetch');
    const data = res.data?.data || null;
    if (data) await writeCache('profile', data);
    return data;
  } catch {
    return readCache<StudentProfile>('profile');
  }
}

export async function getLectureWiseAttendance(params: {
  studentId: number;
  courseId: number;
  courseCompId: number;
}): Promise<Lecture[]> {
  if (memDemo) return getDemoLectures(params.courseId);
  try {
    const res = await proxyClient.post(
      '/attendance/schedule/student/course/attendance/percentage',
      params
    );
    return res.data?.data?.[0]?.lectureList || [];
  } catch {
    return [];
  }
}

export async function getExamSchedule(): Promise<ExamSchedule[]> {
  if (memDemo) return getDemoExamSchedule();
  try {
    const res = await proxyClient.get('/exam/schedule/student/exams');
    const data = res.data?.data || [];
    await writeCache('exam_schedule', data);
    return data;
  } catch {
    return (await readCache<ExamSchedule[]>('exam_schedule')) || [];
  }
}

export async function getExamScore(): Promise<ExamScoreResponse | null> {
  if (memDemo) return DEMO_EXAM_SCORE;
  try {
    const res = await proxyClient.get('/exam/score/get/score');
    const data = res.data?.data || null;
    if (data) await writeCache('exam_score', data);
    return data;
  } catch {
    return readCache<ExamScoreResponse>('exam_score');
  }
}

export async function getExamSessions(studentId: number | string): Promise<ExamSession[]> {
  if (memDemo) return DEMO_SESSIONS;
  try {
    const res = await proxyClient.get(
      `/exam/form/session/config/getById/student/${studentId}`
    );
    return res.data?.data || [];
  } catch {
    return [];
  }
}

export async function getHallTicketOptions(sessionId: number): Promise<HallTicketOption[]> {
  if (memDemo) return DEMO_HALL_TICKETS[sessionId] || [];
  try {
    const res = await proxyClient.get(
      `/exam/hall-ticket/student/download/options/${sessionId}`
    );
    return res.data?.data || [];
  } catch {
    return [];
  }
}

export async function downloadHallTicket(id: number, title: string): Promise<void> {
  const safeName = title.replace(/[^a-zA-Z0-9_-]/g, '_');

  if (memDemo) {
    const file = new File(Paths.cache, `${safeName}_DEMO.txt`);
    file.create({ overwrite: true });
    file.write(
      `KIET GROUP OF INSTITUTIONS - DEMO ADMIT CARD\n` +
        `Document: ${title}\nStudent: ${DEMO_USER_DETAILS.fullName} (${DEMO_USER_DETAILS.rollNumber})\n` +
        `Branch: ${DEMO_USER_DETAILS.branchShortName} | ${DEMO_USER_DETAILS.semesterName}\n` +
        `Note: Log in with your real CyberVidya account to download the official ERP PDF.\n`
    );
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri, { mimeType: 'text/plain', dialogTitle: title });
    }
    return;
  }

  if (!memToken) throw new Error('Not authenticated');
  const dest = new File(Paths.cache, `${safeName}.pdf`);
  const url = `${CYBERVIDYA_BASE}/report/pdf/exam/student/hall-ticket/download/${encodeURIComponent(
    String(id)
  )}`;
  const downloaded = await File.downloadFileAsync(url, dest, {
    headers: {
      ...CYBERVIDYA_HEADERS,
      Authorization: memToken,
      ...(memUid ? { UID: memUid } : {}),
    },
    idempotent: true,
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(downloaded.uri, {
      mimeType: 'application/pdf',
      dialogTitle: title,
    });
  }
}

const FINDMYSEAT_BASE = 'https://findmyseat.duckdns.org';

export async function getFindSeatDates(): Promise<{
  dates: string[];
  offline?: boolean;
}> {
  if (memDemo) {
    const t0 = new Date();
    const t1 = new Date();
    t1.setDate(t0.getDate() + 1);
    const t2 = new Date();
    t2.setDate(t0.getDate() + 3);
    return { dates: [formatYMD(t0), formatYMD(t1), formatYMD(t2)] };
  }
  try {
    const res = await axios.get<{ dates?: string[] }>(`${FINDMYSEAT_BASE}/api/exam-dates`, {
      headers: { Accept: 'application/json' },
      timeout: 10000,
    });
    return { dates: Array.isArray(res.data?.dates) ? res.data.dates : [] };
  } catch {
    return { dates: [], offline: true };
  }
}

export async function searchFindSeat(params: {
  roll_number: string;
  exam_date: string;
  course?: string;
  department?: string;
  year_semester?: string;
}): Promise<FindSeatSearchResponse> {
  if (memDemo) {
    return {
      status: 'ok',
      result: {
        building: 'E-Block',
        floor: '3rd Floor',
        room: 'E-412',
        seat: 'R4 · C3',
        exam_name: 'ESE ODD SEM 2026-27 (SAMPLE PLAN)',
        roll_number: params.roll_number || DEMO_USER_DETAILS.registrationNumber,
        exam_date: params.exam_date || formatYMD(new Date()),
        exam_time: '01:30 PM – 04:30 PM',
        course: params.course || DEMO_USER_DETAILS.degreeName,
        department: params.department || DEMO_USER_DETAILS.branchShortName,
        year_semester: params.year_semester || DEMO_USER_DETAILS.semesterName,
        seat_position: { block: 1, row: 4, col: 3 },
        seat_grid: { rows: 6, cols: 5 },
        seat_blocks: [
          { block: 1, rows: 6, cols: 5, col_start: 1, col_gaps: [2] },
          { block: 2, rows: 6, cols: 4, col_start: 6, col_gaps: [2] },
        ],
      },
    };
  }

  try {
    const res = await axios.post<FindSeatSearchResponse>(
      `${FINDMYSEAT_BASE}/api/search`,
      {
        roll_number: params.roll_number.trim(),
        course: (params.course || '').trim(),
        department: (params.department || '').trim(),
        year_semester: (params.year_semester || '').trim(),
        exam_date: params.exam_date.trim(),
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
    if (res.data && typeof res.data.status === 'string') {
      return res.data;
    }
    return {
      status: 'error',
      message: 'Unexpected response from FindMySeat server.',
    };
  } catch (err: any) {
    return {
      status: 'error',
      message: err?.message
        ? `Could not reach FindMySeat server (${err.message}).`
        : 'Could not reach FindMySeat server. Check your internet connection.',
    };
  }
}
