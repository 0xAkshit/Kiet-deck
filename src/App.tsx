import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  GraduationCap,
  LayoutGrid,
  LogOut,
  Moon,
  Plane,
  Sun,
} from 'lucide-react';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import {
  clearSession,
  fetchAuthenticatedPhotoUrl,
  getAuthToken,
  getDashboardAttendance,
  getLectureWiseAttendance,
  getRegisteredCourses,
  getStudentProfile,
  getUserDetails,
  getWeeklySchedule,
  isDemoMode,
  isUsingCachedSnapshot,
  onAuthExpired,
} from './services/api';
import {
  DashboardAttendance,
  RegisteredCourse,
  StudentProfile,
  ThemeAccent,
  TimetableEvent,
  TodayStatus,
  UserDetails,
} from './types';
import { isSameDay, parseCyberDate } from './utils/attendance';
import { LoginView } from './components/LoginView';
import { DashboardPage } from './components/DashboardPage';
import { TimetablePage } from './components/TimetablePage';
import { TripPlannerPage } from './components/TripPlannerPage';
import { ExamsPage } from './components/ExamsPage';
import { CourseDetailsModal } from './components/CourseDetailsModal';
import { LegalPage } from './components/LegalPages';

type NavTab = 'dashboard' | 'timetable' | 'planner' | 'exams';

function AppContent() {
  const { isDark, accent, toggleDark, setAccent } = useTheme();
  const [legalRoute, setLegalRoute] = useState<'privacy' | 'terms' | null>(() => {
    const p = window.location.pathname;
    if (p === '/privacy') return 'privacy';
    if (p === '/terms') return 'terms';
    return null;
  });
  const [authenticated, setAuthenticated] = useState<boolean>(() => {
    return Boolean(getAuthToken() || isDemoMode());
  });
  const [sessionNotice, setSessionNotice] = useState('');
  const [cachedMode, setCachedMode] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [userDetails, setUserDetails] = useState<UserDetails | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<DashboardAttendance | null>(null);
  const [courses, setCourses] = useState<RegisteredCourse[]>([]);
  const [schedule, setSchedule] = useState<TimetableEvent[]>([]);
  const [todayStatusMap, setTodayStatusMap] = useState<Record<number, TodayStatus>>({});

  const [selectedCourse, setSelectedCourse] = useState<RegisteredCourse | null>(null);
  const [targets, setTargets] = useState<Record<number, number>>(() => {
    try {
      const saved = localStorage.getItem('cp_targets');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const handleUpdateTarget = (courseId: number, nextTarget: number) => {
    setTargets((prev) => {
      const updated = { ...prev, [courseId]: nextTarget };
      localStorage.setItem('cp_targets', JSON.stringify(updated));
      return updated;
    });
  };

  const handleLogout = useCallback((notice = '') => {
    clearSession();
    setAuthenticated(false);
    setSessionNotice(notice);
    setUserDetails(null);
    setCourses([]);
    setSchedule([]);
    setPhotoUrl(null);
  }, []);

  useEffect(() => {
    return onAuthExpired(() => {
      if (!isDemoMode()) {
        handleLogout('CyberVidya session expired. Please sign in again.');
      }
    });
  }, [handleLogout]);

  const computeTodayStatuses = useCallback(
    async (courseList: RegisteredCourse[], schedList: TimetableEvent[]) => {
      const today = new Date();
      const dow = today.getDay();
      if (dow === 0 || dow === 6) {
        setTodayStatusMap({});
        return;
      }

      const todayClasses = schedList.filter(
        (s) => s.type !== 'HOLIDAY' && isSameDay(parseCyberDate(s.start), today)
      );
      if (todayClasses.length === 0) {
        setTodayStatusMap({});
        return;
      }

      const map: Record<number, TodayStatus> = {};
      const now = new Date();

      await Promise.all(
        courseList.map(async (course) => {
          const code = course.courseCode.trim();
          const match = todayClasses.find((c) => c.courseCode?.trim() === code);
          if (!match) return;

          const endTime = parseCyberDate(match.end);
          if (now < endTime) {
            map[course.courseId] = 'SCHEDULED';
            return;
          }

          const comp = course.studentCourseCompDetails?.[0];
          if (!comp) return;

          const lectures = await getLectureWiseAttendance({
            studentId: course.studentId,
            courseId: course.courseId,
            courseCompId: comp.courseCompId,
          });
          const todayRec = lectures.find((l) =>
            isSameDay(new Date(`${l.planLecDate}T12:00:00`), today)
          );
          if (todayRec?.attendance === 'PRESENT' || todayRec?.attendance === 'ABSENT') {
            map[course.courseId] = todayRec.attendance;
          } else {
            map[course.courseId] = 'PENDING';
          }
        })
      );

      setTodayStatusMap(map);
    },
    []
  );

  const loadPortalData = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const [details, dash, courseList, sched, prof] = await Promise.all([
        getUserDetails(),
        getDashboardAttendance(),
        getRegisteredCourses(),
        getWeeklySchedule(),
        getStudentProfile(),
      ]);
      setUserDetails(details);
      setDashboard(dash);
      setCourses(courseList);
      setSchedule(sched);
      setProfile(prof);
      setCachedMode(isUsingCachedSnapshot());

      if (prof?.profilePhoto) {
        fetchAuthenticatedPhotoUrl(prof.profilePhoto).then((url) => {
          if (url) setPhotoUrl(url);
        });
      }

      computeTodayStatuses(courseList, sched);
    } catch (err: any) {
      setError(err?.message || 'Unable to sync with CyberVidya.');
    } finally {
      setLoading(false);
    }
  }, [computeTodayStatuses]);

  useEffect(() => {
    if (authenticated) {
      loadPortalData();
    }
  }, [authenticated, loadPortalData]);

  // Quick number shortcuts 1-4 to jump tabs
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '1') setActiveTab('dashboard');
      if (e.key === '2') setActiveTab('timetable');
      if (e.key === '3') setActiveTab('planner');
      if (e.key === '4') setActiveTab('exams');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (legalRoute) {
    return (
      <LegalPage
        mode={legalRoute}
        onBack={() => {
          window.history.pushState({}, '', '/');
          setLegalRoute(null);
        }}
      />
    );
  }

  if (!authenticated) {
    return (
      <LoginView
        sessionNotice={sessionNotice}
        onOpenLegal={(page) => {
          window.history.pushState({}, '', `/${page}`);
          setLegalRoute(page);
        }}
        onAuthenticated={() => {
          setSessionNotice('');
          setAuthenticated(true);
        }}
      />
    );
  }

  const navItems: { id: NavTab; label: string; icon: typeof LayoutGrid }[] = [
    { id: 'dashboard', label: 'Attendance', icon: LayoutGrid },
    { id: 'timetable', label: 'Timetable', icon: CalendarDays },
    { id: 'planner', label: 'Leave Planner', icon: Plane },
    { id: 'exams', label: 'Exams & CGPA', icon: GraduationCap },
  ];

  const accents: { id: ThemeAccent; color: string; label: string }[] = [
    { id: 'emerald', color: '#EA580C', label: 'Orange' },
    { id: 'ocean', color: '#2563EB', label: 'Cobalt' },
    { id: 'coral', color: '#0F766E', label: 'Pine' },
  ];

  const studentId = userDetails?.studentId || courses[0]?.studentId;

  const handleTabChange = (tab: NavTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  return (
    <div className="shell">
      {/* Crisp Top Navigation */}
      <header className="navbar">
        <div className="navbar-inner">
          <div className="navbar-left">
            <button
              type="button"
              className="brand-mark"
              onClick={() => handleTabChange('dashboard')}
            >
              <div className="brand-badge">K/</div>
              <span>KIET Deck</span>
              {isDemoMode() && (
                <span className="badge badge-neutral mono" style={{ fontSize: '0.66rem', padding: '2px 6px' }}>
                  SAMPLE
                </span>
              )}
              {cachedMode && !isDemoMode() && (
                <span
                  className="badge badge-warning mono"
                  title="Showing cached snapshot; sign out and re-login for fresh live sync"
                  style={{ fontSize: '0.66rem', padding: '2px 6px' }}
                >
                  CACHED
                </span>
              )}
            </button>

            <nav className="top-tabs">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleTabChange(item.id)}
                  className={`top-tab ${activeTab === item.id ? 'active' : ''}`}
                >
                  <item.icon size={15} />
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="navbar-actions">
            <div className="accent-dots" aria-label="Accent color">
              {accents.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className="accent-dot"
                  title={`Accent: ${a.label}`}
                  onClick={() => setAccent(a.id)}
                  style={{
                    background: a.color,
                    borderColor: accent === a.id ? 'var(--text-primary)' : 'transparent',
                  }}
                />
              ))}
            </div>

            <button
              className="btn btn-ghost btn-sm"
              onClick={toggleDark}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              style={{ padding: '5px 8px' }}
            >
              {isDark ? <Sun size={14} /> : <Moon size={14} />}
            </button>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                paddingLeft: 6,
                borderLeft: '1px solid var(--border)',
              }}
            >
              {photoUrl ? (
                <img
                  src={photoUrl}
                  alt={userDetails?.fullName || 'Student'}
                  style={{ width: 26, height: 26, borderRadius: 6, objectFit: 'cover' }}
                />
              ) : (
                <div
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 6,
                    background: 'var(--bg-subtle)',
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 700,
                    fontSize: '0.76rem',
                  }}
                >
                  {(userDetails?.fullName || profile?.fullName || 'K').charAt(0)}
                </div>
              )}
              <div className="hide-mobile" style={{ lineHeight: 1.15 }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                  {userDetails?.fullName || 'KIET Student'}
                </div>
                <div className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                  {userDetails?.rollNumber || 'Connected'}
                </div>
              </div>
            </div>

            <button
              className="btn btn-ghost btn-sm"
              onClick={() => handleLogout('')}
              title={isDemoMode() ? 'Exit Sample Mode' : 'Sign Out'}
              style={{ color: 'var(--text-muted)', padding: '5px 8px' }}
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </header>

      <main className="page-wrap">
        {error && (
          <div
            className="panel"
            style={{
              marginBottom: 16,
              background: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)',
              fontWeight: 500,
            }}
          >
            {error}
          </div>
        )}

        {loading ? (
          <div style={{ display: 'grid', gap: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div style={{ display: 'grid', gap: 8 }}>
                <div className="skeleton" style={{ width: 220, height: 24 }} />
                <div className="skeleton" style={{ width: 160, height: 14 }} />
              </div>
              <div className="skeleton" style={{ width: 76, height: 32 }} />
            </div>
            <div className="split-hero">
              <div className="panel" style={{ display: 'grid', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                  <div className="skeleton" style={{ width: 104, height: 104, borderRadius: 999 }} />
                  <div style={{ flex: 1, display: 'grid', gap: 10 }}>
                    <div className="skeleton" style={{ width: '55%', height: 14 }} />
                    <div className="skeleton" style={{ width: '80%', height: 28 }} />
                    <div className="skeleton" style={{ width: '65%', height: 14 }} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  <div className="skeleton" style={{ height: 54, borderRadius: 12 }} />
                  <div className="skeleton" style={{ height: 54, borderRadius: 12 }} />
                  <div className="skeleton" style={{ height: 54, borderRadius: 12 }} />
                </div>
              </div>
              <div className="panel" style={{ display: 'grid', gap: 10 }}>
                <div className="skeleton" style={{ width: 140, height: 14 }} />
                <div className="skeleton" style={{ height: 54, borderRadius: 10 }} />
                <div className="skeleton" style={{ height: 54, borderRadius: 10 }} />
                <div className="skeleton" style={{ height: 54, borderRadius: 10 }} />
              </div>
            </div>
            <div className="panel" style={{ display: 'grid', gap: 12 }}>
              <div className="skeleton" style={{ height: 40, borderRadius: 10 }} />
              <div className="skeleton" style={{ height: 48, borderRadius: 10 }} />
              <div className="skeleton" style={{ height: 48, borderRadius: 10 }} />
              <div className="skeleton" style={{ height: 48, borderRadius: 10 }} />
            </div>
          </div>
        ) : (
          <div key={activeTab} className="view-enter">
            {activeTab === 'dashboard' && (
              <DashboardPage
                userDetails={userDetails}
                dashboard={dashboard}
                courses={courses}
                schedule={schedule}
                todayStatusMap={todayStatusMap}
                targets={targets}
                onSelectCourse={setSelectedCourse}
              />
            )}
            {activeTab === 'timetable' && <TimetablePage schedule={schedule} />}
            {activeTab === 'planner' && (
              <TripPlannerPage courses={courses} schedule={schedule} targets={targets} />
            )}
            {activeTab === 'exams' && <ExamsPage studentId={studentId} userDetails={userDetails} />}
          </div>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="mobile-nav">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => handleTabChange(item.id)}
            className={`mobile-nav-btn ${activeTab === item.id ? 'active' : ''}`}
          >
            <item.icon size={17} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {selectedCourse && (
        <CourseDetailsModal
          course={selectedCourse}
          targetPct={targets[selectedCourse.courseId] || 75}
          onUpdateTarget={handleUpdateTarget}
          onClose={() => setSelectedCourse(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}
