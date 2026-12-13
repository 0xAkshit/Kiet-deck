import axios from 'axios';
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

const TOKEN_KEY = 'cp_auth_token';
const UID_KEY = 'cp_auth_uid';
const DEMO_KEY = 'cp_demo_mode';
const CACHE_PREFIX = 'cp_cache_';

let lastLoginAt = 0;
let usingCachedSnapshot = false;

export function isUsingCachedSnapshot(): boolean {
  return usingCachedSnapshot;
}

export function isDemoMode(): boolean {
  return localStorage.getItem(DEMO_KEY) === 'true';
}

export function setDemoMode(enabled: boolean) {
  if (enabled) {
    localStorage.setItem(DEMO_KEY, 'true');
  } else {
    localStorage.removeItem(DEMO_KEY);
  }
}

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getAuthUid(): string | null {
  return localStorage.getItem(UID_KEY);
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

export function saveAuthToken(raw: string, prefix = 'GlobalEducation ', uid?: string | number | null): string {
  const normalized = normalizeToken(raw, prefix);
  localStorage.setItem(TOKEN_KEY, normalized);
  if (uid !== undefined && uid !== null && String(uid).trim() !== '') {
    localStorage.setItem(UID_KEY, String(uid));
  }
  usingCachedSnapshot = false;
  lastLoginAt = Date.now();
  return normalized;
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(UID_KEY);
  localStorage.removeItem(DEMO_KEY);
  usingCachedSnapshot = false;
  Object.keys(localStorage)
    .filter((k) => k.startsWith(CACHE_PREFIX))
    .forEach((k) => localStorage.removeItem(k));
}

function writeCache(key: string, value: unknown) {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // ignore storage quota
  }
}

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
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

function hasCoreCache(): boolean {
  return Boolean(readCache('user_details') && readCache('courses'));
}

function emitAuthExpired() {
  if (lastLoginAt > 0 && Date.now() - lastLoginAt < 10000) return;
  if (hasCoreCache()) {
    usingCachedSnapshot = true;
    return;
  }
  authListeners.forEach((l) => l());
}

const CYBER_PROXY_BASE = (import.meta.env.VITE_CYBERVIDYA_PROXY_URL || '').replace(/\/+$/, '');

const proxyClient = axios.create({
  baseURL: `${CYBER_PROXY_BASE}/api/cybervidya`,
  timeout: 15000,
});

proxyClient.interceptors.request.use((config) => {
  const token = getAuthToken();
  const uid = getAuthUid();
  if (token) {
    config.headers.Authorization = token;
  }
  if (uid) {
    config.headers.UID = uid;
  }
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

export async function loginWithCredentials(userName: string, password: string): Promise<LoginResult> {
  const res = await axios.post(`${CYBER_PROXY_BASE}/api/auth/login`, { userName, password }, { timeout: 15000 });
  const payload = res.data;
  const inner = payload?.data;
  const cookie = res.headers['x-cyber-cookie'];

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
    saveAuthToken(token, prefix, uid);
    setDemoMode(false);
    return { token };
  }

  if (typeof payload?.message === 'string' && payload.message.toLowerCase().includes('otp')) {
    return { requiresOtp: true, transactionId: '', cookie, message: payload.message };
  }

  throw new Error(payload?.error?.reason || payload?.message || 'Unexpected login response from CyberVidya.');
}

export async function verifyLoginOtp(
  otp: string,
  transactionId: string,
  cookie?: string
): Promise<LoginResult> {
  const res = await axios.post(
    `${CYBER_PROXY_BASE}/api/auth/verify-otp`,
    { otp, transactionId, cookie },
    { timeout: 15000 }
  );
  const payload = res.data;
  const inner = payload?.data;
  const token = extractToken(payload);
  if (!token) {
    throw new Error(payload?.error?.reason || payload?.message || 'Invalid OTP or missing token.');
  }
  const prefix = inner?.auth_pref || 'GlobalEducation ';
  const uid = inner?.id ?? inner?.hdr_uid ?? payload?.id;
  saveAuthToken(token, prefix, uid);
  setDemoMode(false);
  return { token };
}

export async function resendLoginOtp(transactionId: string): Promise<string> {
  const res = await axios.post(`${CYBER_PROXY_BASE}/api/auth/regenerate-otp`, { transactionId }, { timeout: 15000 });
  return res.data?.message || 'OTP resent.';
}

function formatYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function getUserDetails(): Promise<UserDetails> {
  if (isDemoMode()) return DEMO_USER_DETAILS;
  try {
    const res = await proxyClient.get('/attendance/course/component/student');
    const data = res.data?.data;
    if (data) {
      writeCache('user_details', data);
      return data;
    }
    throw new Error('No student details returned.');
  } catch (err) {
    const cached = readCache<UserDetails>('user_details');
    if (cached) return cached;
    throw err;
  }
}

export async function getDashboardAttendance(): Promise<DashboardAttendance> {
  if (isDemoMode()) return DEMO_DASHBOARD;
  try {
    const res = await proxyClient.get('/student/dashboard/attendance');
    const data = res.data?.data;
    if (data) {
      writeCache('dashboard', data);
      return data;
    }
    throw new Error('Failed to load attendance summary.');
  } catch (err) {
    const cached = readCache<DashboardAttendance>('dashboard');
    if (cached) return cached;
    throw err;
  }
}

export async function getRegisteredCourses(): Promise<RegisteredCourse[]> {
  if (isDemoMode()) return DEMO_COURSES;
  try {
    const res = await proxyClient.get('/student/dashboard/registered-courses');
    const data = res.data?.data;
    if (data) {
      writeCache('courses', data);
      return data;
    }
    throw new Error('Failed to load registered courses.');
  } catch (err) {
    const cached = readCache<RegisteredCourse[]>('courses');
    if (cached) return cached;
    throw err;
  }
}

export async function getWeeklySchedule(): Promise<TimetableEvent[]> {
  if (isDemoMode()) return getDemoWeeklySchedule();
  try {
    const start = new Date();
    const end = new Date();
    end.setDate(start.getDate() + 6);
    const res = await proxyClient.get(
      `/student/schedule/class?weekEndDate=${formatYMD(end)}&weekStartDate=${formatYMD(start)}`
    );
    const data = res.data?.data || [];
    writeCache('schedule', data);
    return data;
  } catch {
    return readCache<TimetableEvent[]>('schedule') || [];
  }
}

export async function getStudentProfile(): Promise<StudentProfile | null> {
  if (isDemoMode()) return DEMO_PROFILE;
  try {
    const res = await proxyClient.get('/info/student/fetch');
    const data = res.data?.data || null;
    if (data) writeCache('profile', data);
    return data;
  } catch {
    return readCache<StudentProfile>('profile');
  }
}

export async function fetchAuthenticatedPhotoUrl(photoUrl: string): Promise<string | null> {
  if (isDemoMode()) return null;
  const token = getAuthToken();
  const uid = getAuthUid();
  if (!token || !photoUrl) return null;
  try {
    const res = await axios.get(`${CYBER_PROXY_BASE}/api/profile-photo`, {
      params: { url: photoUrl },
      headers: { Authorization: token, ...(uid ? { UID: uid } : {}) },
      responseType: 'blob',
    });
    return URL.createObjectURL(res.data);
  } catch {
    return null;
  }
}

export async function getLectureWiseAttendance(params: {
  studentId: number;
  courseId: number;
  courseCompId: number;
}): Promise<Lecture[]> {
  if (isDemoMode()) return getDemoLectures(params.courseId);
  try {
    const res = await proxyClient.post('/attendance/schedule/student/course/attendance/percentage', params);
    return res.data?.data?.[0]?.lectureList || [];
  } catch {
    return [];
  }
}

export async function getExamSchedule(): Promise<ExamSchedule[]> {
  if (isDemoMode()) return getDemoExamSchedule();
  try {
    const res = await proxyClient.get('/exam/schedule/student/exams');
    const data = res.data?.data || [];
    writeCache('exam_schedule', data);
    return data;
  } catch {
    return readCache<ExamSchedule[]>('exam_schedule') || [];
  }
}

export async function getExamScore(): Promise<ExamScoreResponse | null> {
  if (isDemoMode()) return DEMO_EXAM_SCORE;
  try {
    const res = await proxyClient.get('/exam/score/get/score');
    const data = res.data?.data || null;
    if (data) writeCache('exam_score', data);
    return data;
  } catch {
    return readCache<ExamScoreResponse>('exam_score');
  }
}

export async function getExamSessions(studentId: number | string): Promise<ExamSession[]> {
  if (isDemoMode()) return DEMO_SESSIONS;
  try {
    const res = await proxyClient.get(`/exam/form/session/config/getById/student/${studentId}`);
    return res.data?.data || [];
  } catch {
    return [];
  }
}

export async function getHallTicketOptions(sessionId: number): Promise<HallTicketOption[]> {
  if (isDemoMode()) return DEMO_HALL_TICKETS[sessionId] || [];
  try {
    const res = await proxyClient.get(`/exam/hall-ticket/student/download/options/${sessionId}`);
    return res.data?.data || [];
  } catch {
    return [];
  }
}

export async function downloadHallTicket(id: number, title: string): Promise<void> {
  if (isDemoMode()) {
    // Generate a clean printable demo receipt/admit summary
    const blob = new Blob(
      [
        `KIET GROUP OF INSTITUTIONS - DEMO ADMIT CARD\n` +
          `Document: ${title}\nStudent: ${DEMO_USER_DETAILS.fullName} (${DEMO_USER_DETAILS.rollNumber})\n` +
          `Branch: ${DEMO_USER_DETAILS.branchShortName} | ${DEMO_USER_DETAILS.semesterName}\n` +
          `Note: Log in with your real CyberVidya account to download the official ERP PDF.\n`,
      ],
      { type: 'text/plain;charset=utf-8' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-zA-Z0-9_-]/g, '_')}_DEMO.txt`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  const token = getAuthToken();
  const uid = getAuthUid();
  if (!token) throw new Error('Not authenticated');
  const res = await axios.get(`${CYBER_PROXY_BASE}/api/hall-ticket/download/${id}`, {
    params: { title },
    headers: { Authorization: token, ...(uid ? { UID: uid } : {}) },
    responseType: 'blob',
  });
  const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function getFindSeatDates(): Promise<{
  dates: string[];
  offline?: boolean;
}> {
  if (isDemoMode()) {
    const t0 = new Date();
    const t1 = new Date();
    t1.setDate(t0.getDate() + 1);
    const t2 = new Date();
    t2.setDate(t0.getDate() + 3);
    return { dates: [formatYMD(t0), formatYMD(t1), formatYMD(t2)] };
  }
  try {
    const res = await axios.get<{ dates?: string[]; error?: string }>(
      '/api/seating/exam-dates',
      { timeout: 10000 }
    );
    if (res.data?.error) {
      return { dates: [], offline: true };
    }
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
  if (isDemoMode()) {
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
      '/api/seating/search',
      {
        roll_number: params.roll_number.trim(),
        course: (params.course || '').trim(),
        department: (params.department || '').trim(),
        year_semester: (params.year_semester || '').trim(),
        exam_date: params.exam_date.trim(),
      },
      { timeout: 12000, validateStatus: () => true }
    );
    if (res.data && typeof res.data.status === 'string') {
      return res.data;
    }
    return { status: 'error', message: 'Unexpected response from FindMySeat server.' };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    return {
      status: 'error',
      message: msg
        ? `Could not reach FindMySeat server (${msg}).`
        : 'Could not reach FindMySeat server.',
    };
  }
}
