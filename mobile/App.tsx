import React, { useCallback, useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather, Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CourseDetailsSheet } from './src/components/CourseDetailsSheet';
import { ScalePressable, SkeletonBox } from './src/components/MotionViews';
import { useResponsive } from './src/hooks/useResponsive';
import { AttendanceScreen } from './src/screens/AttendanceScreen';
import { ExamsScreen } from './src/screens/ExamsScreen';
import { LeavePlannerScreen } from './src/screens/LeavePlannerScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { TimetableScreen } from './src/screens/TimetableScreen';
import {
  clearSession,
  getDashboardAttendance,
  getLectureWiseAttendance,
  getProfilePhotoRequest,
  getRegisteredCourses,
  getStudentProfile,
  getUserDetails,
  getWeeklySchedule,
  initializeSession,
  isDemoMode,
  isUsingCachedSnapshot,
  onAuthExpired,
} from './src/services/api';
import { ACCENT_OPTIONS, ThemeProvider, useTheme } from './src/theme/ThemeContext';
import {
  DashboardAttendance,
  RegisteredCourse,
  StudentProfile,
  TimetableEvent,
  TodayStatus,
  UserDetails,
} from './src/types';
import { getAllCourseNotes, isSameDay, parseCyberDate } from './src/utils/attendance';

type NavTab = 'dashboard' | 'timetable' | 'planner' | 'exams';

const TARGETS_KEY = 'cp_targets';

function AppContent() {
  const { isDark, accent, colors, toggleDark, setAccent } = useTheme();
  const insets = useSafeAreaInsets();
  const { isExpanded, isNarrow, gutter } = useResponsive();

  const [booted, setBooted] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [sessionNotice, setSessionNotice] = useState('');
  const [cachedMode, setCachedMode] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [userDetails, setUserDetails] = useState<UserDetails | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [dashboard, setDashboard] = useState<DashboardAttendance | null>(null);
  const [courses, setCourses] = useState<RegisteredCourse[]>([]);
  const [schedule, setSchedule] = useState<TimetableEvent[]>([]);
  const [todayStatusMap, setTodayStatusMap] = useState<Record<number, TodayStatus>>({});
  const [notesMap, setNotesMap] = useState<Record<number, string>>({});

  const [selectedCourse, setSelectedCourse] = useState<RegisteredCourse | null>(null);
  const [targets, setTargets] = useState<Record<number, number>>({});

  useEffect(() => {
    Promise.all([initializeSession(), AsyncStorage.getItem(TARGETS_KEY)]).then(
      ([sess, savedTargets]) => {
        setAuthenticated(sess.authenticated);
        if (savedTargets) {
          try {
            setTargets(JSON.parse(savedTargets));
          } catch {
            // ignore
          }
        }
        setBooted(true);
      }
    );
  }, []);

  const handleUpdateTarget = (courseId: number, nextTarget: number) => {
    setTargets((prev) => {
      const updated = { ...prev, [courseId]: nextTarget };
      AsyncStorage.setItem(TARGETS_KEY, JSON.stringify(updated)).catch(() => {});
      return updated;
    });
  };

  const handleLogout = useCallback(async (notice = '') => {
    await clearSession();
    setAuthenticated(false);
    setSessionNotice(notice);
    setUserDetails(null);
    setCourses([]);
    setSchedule([]);
    setProfile(null);
    setTodayStatusMap({});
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

  const loadPortalData = useCallback(
    async (isPullRefresh = false) => {
      if (isPullRefresh) setRefreshing(true);
      else setLoading(true);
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

        getAllCourseNotes(courseList.map((c) => c.courseId)).then(setNotesMap);
        computeTodayStatuses(courseList, sched);
      } catch (err: any) {
        setError(err?.message || 'Unable to sync with CyberVidya.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [computeTodayStatuses]
  );

  useEffect(() => {
    if (booted && authenticated) {
      loadPortalData(false);
    }
  }, [booted, authenticated, loadPortalData]);

  if (!booted) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.canvas, alignItems: 'center', justifyContent: 'center' }}>
        <View style={[styles.brandBadge, { backgroundColor: colors.accentBg, width: 48, height: 48, borderRadius: 14 }]}>
          <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 18 }}>K/</Text>
        </View>
      </View>
    );
  }

  if (!authenticated) {
    return (
      <LoginScreen
        sessionNotice={sessionNotice}
        onAuthenticated={() => {
          setSessionNotice('');
          setAuthenticated(true);
        }}
      />
    );
  }

  const navItems: {
    id: NavTab;
    label: string;
    shortLabel: string;
    icon: keyof typeof Ionicons.glyphMap;
  }[] = [
    { id: 'dashboard', label: 'Attendance', shortLabel: 'Home', icon: 'grid-outline' },
    { id: 'timetable', label: 'Timetable', shortLabel: 'Schedule', icon: 'calendar-outline' },
    { id: 'planner', label: 'Leave Planner', shortLabel: 'Planner', icon: 'airplane-outline' },
    { id: 'exams', label: 'Exams & CGPA', shortLabel: 'Exams', icon: 'school-outline' },
  ];

  const photoReq = getProfilePhotoRequest(profile?.profilePhoto);
  const studentId = userDetails?.studentId || courses[0]?.studentId;
  const initialChar = (userDetails?.fullName || profile?.fullName || 'K').charAt(0).toUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Top App Bar */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top + 8,
            paddingHorizontal: gutter,
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
          <View style={[styles.brandBadge, { backgroundColor: colors.accentBg }]}>
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 }}>K/</Text>
          </View>
          <Text style={{ fontSize: 16.5, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.4 }}>
            KIET Deck
          </Text>
          {isDemoMode() ? (
            <View style={[styles.statusBadge, { backgroundColor: colors.subtle }]}>
              <Text style={{ fontSize: 10, fontWeight: '800', color: colors.textSecondary }}>
                SAMPLE
              </Text>
            </View>
          ) : cachedMode ? (
            <View style={[styles.statusBadge, { backgroundColor: colors.warningSoft }]}>
              <Text style={{ fontSize: 10, fontWeight: '800', color: colors.warning }}>
                CACHED
              </Text>
            </View>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: isNarrow ? 6 : 8 }}>
          <View style={[styles.accentBar, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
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
            style={[styles.topIconBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
          >
            <Feather name={isDark ? 'sun' : 'moon'} size={15} color={colors.textPrimary} />
          </ScalePressable>

          {photoReq ? (
            <Image
              source={photoReq}
              style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: colors.subtle }}
            />
          ) : (
            <View style={[styles.avatarBox, { backgroundColor: colors.subtle }]}>
              <Text style={{ fontSize: 12.5, fontWeight: '800', color: colors.textPrimary }}>
                {initialChar}
              </Text>
            </View>
          )}

          <ScalePressable
            onPress={() => handleLogout('')}
            style={[styles.topIconBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
          >
            <Feather name="log-out" size={14} color={colors.textMuted} />
          </ScalePressable>
        </View>
      </View>

      {/* Main Responsive Shell: Left Rail on Tablets + Content + Bottom Dock on Phones */}
      <View style={{ flex: 1, flexDirection: isExpanded ? 'row' : 'column' }}>
        {isExpanded && (
          <View
            style={[
              styles.navRail,
              {
                backgroundColor: colors.surface,
                borderRightColor: colors.border,
                paddingBottom: insets.bottom + 16,
              },
            ]}
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <ScalePressable
                  key={item.id}
                  onPress={() => setActiveTab(item.id)}
                  style={[
                    styles.railItem,
                    active && { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name={item.icon}
                    size={21}
                    color={active ? colors.accent : colors.textMuted}
                  />
                  <Text
                    style={{
                      fontSize: 10.5,
                      fontWeight: '700',
                      color: active ? colors.accent : colors.textMuted,
                      marginTop: 4,
                    }}
                    numberOfLines={1}
                  >
                    {item.shortLabel}
                  </Text>
                </ScalePressable>
              );
            })}
          </View>
        )}

        <View style={{ flex: 1 }}>
          {error ? (
            <View
              style={{
                marginHorizontal: gutter,
                marginTop: 12,
                padding: 12,
                borderRadius: 12,
                backgroundColor: colors.dangerSoft,
                borderWidth: 1,
                borderColor: colors.danger,
              }}
            >
              <Text style={{ color: colors.danger, fontSize: 13, fontWeight: '600' }}>{error}</Text>
            </View>
          ) : null}

          {loading ? (
            <View style={{ padding: gutter, gap: 14 }}>
              <SkeletonBox height={190} borderRadius={18} />
              <SkeletonBox height={140} borderRadius={18} />
              <SkeletonBox height={120} borderRadius={18} />
            </View>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <AttendanceScreen
                  userDetails={userDetails}
                  dashboard={dashboard}
                  courses={courses}
                  schedule={schedule}
                  todayStatusMap={todayStatusMap}
                  targets={targets}
                  notesMap={notesMap}
                  refreshing={refreshing}
                  onRefresh={() => loadPortalData(true)}
                  onSelectCourse={setSelectedCourse}
                />
              )}
              {activeTab === 'timetable' && (
                <TimetableScreen
                  schedule={schedule}
                  refreshing={refreshing}
                  onRefresh={() => loadPortalData(true)}
                />
              )}
              {activeTab === 'planner' && (
                <LeavePlannerScreen
                  courses={courses}
                  schedule={schedule}
                  targets={targets}
                  refreshing={refreshing}
                  onRefresh={() => loadPortalData(true)}
                />
              )}
              {activeTab === 'exams' && (
                <ExamsScreen
                  studentId={studentId}
                  refreshing={refreshing}
                  onRefresh={() => loadPortalData(true)}
                />
              )}
            </>
          )}
        </View>

        {/* Mobile Bottom Tab Dock */}
        {!isExpanded && (
          <View
            style={[
              styles.bottomDock,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.border,
                paddingBottom: Math.max(8, insets.bottom),
              },
            ]}
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <ScalePressable
                  key={item.id}
                  onPress={() => setActiveTab(item.id)}
                  scaleTo={0.94}
                  style={[
                    styles.dockBtn,
                    active && { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name={item.icon}
                    size={19}
                    color={active ? colors.accent : colors.textMuted}
                  />
                  <Text
                    style={{
                      fontSize: 10.5,
                      fontWeight: '700',
                      color: active ? colors.accent : colors.textMuted,
                    }}
                    numberOfLines={1}
                  >
                    {item.shortLabel}
                  </Text>
                </ScalePressable>
              );
            })}
          </View>
        )}
      </View>

      <CourseDetailsSheet
        course={selectedCourse}
        targetPct={selectedCourse ? targets[selectedCourse.courseId] || 75 : 75}
        onUpdateTarget={handleUpdateTarget}
        onNoteSaved={(courseId, note) => {
          setNotesMap((prev) => {
            const copy = { ...prev };
            if (note.trim()) copy[courseId] = note;
            else delete copy[courseId];
            return copy;
          });
        }}
        onClose={() => setSelectedCourse(null)}
      />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  topBar: {
    paddingBottom: 10,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brandBadge: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  accentBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: 1,
  },
  accentDot: {
    width: 13,
    height: 13,
    borderRadius: 99,
    borderWidth: 2,
  },
  topIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navRail: {
    width: 88,
    borderRightWidth: 1,
    paddingTop: 14,
    paddingHorizontal: 8,
    gap: 8,
  },
  railItem: {
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    flexDirection: 'row',
    paddingTop: 6,
    paddingHorizontal: 8,
    gap: 4,
    ...(Platform.OS === 'android' ? { elevation: 10 } : {}),
  },
  dockBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 7,
    borderRadius: 12,
  },
});
