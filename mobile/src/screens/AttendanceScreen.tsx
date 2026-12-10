import React, { useMemo, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AttendanceRing } from '../components/AttendanceRing';
import { FadeSlideView, ScalePressable } from '../components/MotionViews';
import { useResponsive } from '../hooks/useResponsive';
import { useTheme } from '../theme/ThemeContext';
import {
  DashboardAttendance,
  RegisteredCourse,
  TimetableEvent,
  TodayStatus,
  UserDetails,
} from '../types';
import {
  buildTodayBunkAdvisor,
  exportAttendanceCSV,
  formatTime12,
  getAttendanceStats,
  parseCyberDate,
} from '../utils/attendance';

interface AttendanceScreenProps {
  userDetails: UserDetails | null;
  dashboard: DashboardAttendance | null;
  courses: RegisteredCourse[];
  schedule: TimetableEvent[];
  todayStatusMap: Record<number, TodayStatus>;
  targets: Record<number, number>;
  notesMap: Record<number, string>;
  refreshing: boolean;
  onRefresh: () => void;
  onSelectCourse: (course: RegisteredCourse) => void;
}

export function AttendanceScreen({
  userDetails,
  dashboard,
  courses,
  schedule,
  todayStatusMap,
  targets,
  notesMap,
  refreshing,
  onRefresh,
  onSelectCourse,
}: AttendanceScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, isNarrow, isMedium, isExpanded, gridCols, gutter, maxWidth, ringSize } =
    useResponsive();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'safe' | 'warning' | 'danger'>('all');
  const [simOffsets, setSimOffsets] = useState<Record<number, { present: number; total: number }>>(
    {}
  );

  const railWidth = isExpanded ? 88 : 0;
  const availableWidth = Math.min(width - railWidth, maxWidth) - gutter * 2;
  const cardGap = 12;
  const cardWidth =
    gridCols === 1 ? availableWidth : (availableWidth - cardGap * (gridCols - 1)) / gridCols;

  const adjustSim = (courseId: number, attended: boolean) => {
    setSimOffsets((prev) => {
      const cur = prev[courseId] || { present: 0, total: 0 };
      return {
        ...prev,
        [courseId]: {
          present: cur.present + (attended ? 1 : 0),
          total: cur.total + 1,
        },
      };
    });
  };

  const resetSim = (courseId: number) => {
    setSimOffsets((prev) => {
      const copy = { ...prev };
      delete copy[courseId];
      return copy;
    });
  };

  const summary = useMemo(() => {
    let totalPresent = 0;
    let totalHeld = 0;
    let safeCount = 0;
    let riskCount = 0;

    courses.forEach((c) => {
      const d = c.studentCourseCompDetails?.[0];
      const baseP = d?.presentLecture || 0;
      const baseT = d?.totalLecture || 0;
      const offset = simOffsets[c.courseId] || { present: 0, total: 0 };
      const p = baseP + offset.present;
      const t = baseT + offset.total;
      totalPresent += p;
      totalHeld += t;
      const target = targets[c.courseId] || 75;
      const st = getAttendanceStats(p, t, target);
      if (st.status === 'safe') safeCount++;
      else riskCount++;
    });

    const computedPct = totalHeld > 0 ? (totalPresent / totalHeld) * 100 : dashboard?.presentPerc || 0;
    const hasSim = Object.keys(simOffsets).length > 0;
    const overallPct = hasSim ? computedPct : (dashboard?.presentPerc ?? computedPct);
    const overallStats = getAttendanceStats(totalPresent, totalHeld, 75);

    return { totalPresent, totalHeld, safeCount, riskCount, overallPct, hasSim, overallStats };
  }, [courses, dashboard, simOffsets, targets]);

  const todayAdvisor = useMemo(
    () => buildTodayBunkAdvisor(courses, schedule, targets),
    [courses, schedule, targets]
  );

  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      const q = search.trim().toLowerCase();
      if (q && !c.courseName.toLowerCase().includes(q) && !c.courseCode.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === 'all') return true;
      const d = c.studentCourseCompDetails?.[0];
      const off = simOffsets[c.courseId] || { present: 0, total: 0 };
      const st = getAttendanceStats(
        (d?.presentLecture || 0) + off.present,
        (d?.totalLecture || 0) + off.total,
        targets[c.courseId] || 75
      );
      return st.status === filter;
    });
  }, [courses, search, filter, simOffsets, targets]);

  const handleExport = async () => {
    try {
      await exportAttendanceCSV(courses, userDetails?.fullName || 'KIET_Student');
    } catch (err: any) {
      Alert.alert('Export failed', err?.message || 'Unable to share CSV.');
    }
  };

  const renderTodayBadge = (status?: TodayStatus) => {
    if (!status) return null;
    const map = {
      PRESENT: { bg: colors.safeSoft, fg: colors.safe, label: 'Present' },
      ABSENT: { bg: colors.dangerSoft, fg: colors.danger, label: 'Absent' },
      SCHEDULED: { bg: colors.accentSoft, fg: colors.accent, label: 'Upcoming' },
      PENDING: { bg: colors.warningSoft, fg: colors.warning, label: 'Pending' },
    }[status];

    return (
      <View style={[styles.badge, { backgroundColor: map.bg }]}>
        <Text style={{ fontSize: 11, fontWeight: '700', color: map.fg }}>{map.label}</Text>
      </View>
    );
  };

  const overallBarColor =
    summary.overallPct >= 75
      ? colors.safe
      : summary.overallPct >= 65
        ? colors.warning
        : colors.danger;

  const eligibleCount = courses.filter((c) => {
    const d = c.studentCourseCompDetails?.[0];
    return d && getAttendanceStats(d.presentLecture, d.totalLecture, 75).percentage >= 75;
  }).length;
  const condoneCount = courses.filter((c) => {
    const d = c.studentCourseCompDetails?.[0];
    if (!d || d.totalLecture === 0) return false;
    const p = (d.presentLecture / d.totalLecture) * 100;
    return p >= 65 && p < 75;
  }).length;
  const dangerCount = courses.filter((c) => {
    const d = c.studentCourseCompDetails?.[0];
    return d && d.totalLecture > 0 && (d.presentLecture / d.totalLecture) * 100 < 65;
  }).length;

  return (
    <ScrollView
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
      }
      contentContainerStyle={{
        paddingHorizontal: gutter,
        paddingTop: 14,
        paddingBottom: isExpanded ? 32 : 96 + insets.bottom,
        alignItems: 'center',
      }}
    >
      <View style={{ width: '100%', maxWidth, gap: 16 }}>
        {/* Header */}
        <FadeSlideView>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: isNarrow ? 20 : 23,
                  fontWeight: '800',
                  color: colors.textPrimary,
                  letterSpacing: -0.5,
                }}
              >
                {userDetails?.fullName || 'Attendance Ledger'}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 }}>
                {userDetails?.branchShortName ? (
                  <View style={[styles.badge, { backgroundColor: colors.subtle }]}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                      {userDetails.branchShortName}
                    </Text>
                  </View>
                ) : null}
                <Text style={{ fontSize: 12.5, color: colors.textMuted }}>
                  {userDetails?.semesterName}
                  {userDetails?.admissionBatchName ? ` · ${userDetails.admissionBatchName}` : ''}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              {summary.hasSim ? (
                <ScalePressable
                  onPress={() => setSimOffsets({})}
                  style={[styles.smallBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <Feather name="rotate-ccw" size={13} color={colors.textPrimary} />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textPrimary }}>
                    Reset
                  </Text>
                </ScalePressable>
              ) : null}
              <ScalePressable
                onPress={handleExport}
                style={[styles.smallBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Feather name="download" size={13} color={colors.textPrimary} />
                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textPrimary }}>
                  CSV
                </Text>
              </ScalePressable>
            </View>
          </View>
        </FadeSlideView>

        {/* Split Hero on Tablets/Foldables, Stacked on Phones */}
        <View style={{ flexDirection: isMedium ? 'row' : 'column', gap: 14 }}>
          {/* Hero Aggregate Card */}
          <FadeSlideView delay={35} style={{ flex: isMedium ? 1.15 : undefined }}>
            <View
              style={[
                styles.panel,
                { backgroundColor: colors.surface, borderColor: colors.border, gap: 16 },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: isNarrow ? 12 : 16, flex: 1 }}>
                  <AttendanceRing percentage={summary.overallPct} size={ringSize} strokeWidth={8} label="Overall" />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '700',
                        color: colors.textMuted,
                        textTransform: 'uppercase',
                        letterSpacing: 0.7,
                      }}
                    >
                      {summary.hasSim ? 'Simulated Aggregate' : 'Aggregate'}
                    </Text>
                    <Text
                      style={{
                        fontSize: 14.5,
                        fontWeight: '700',
                        color: colors.textPrimary,
                        marginTop: 5,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {summary.totalPresent}{' '}
                      <Text style={{ color: colors.textMuted, fontWeight: '500' }}>
                        / {summary.totalHeld} lectures
                      </Text>
                    </Text>
                    <Text style={{ fontSize: 12.5, color: colors.textSecondary, marginTop: 4 }}>
                      {summary.overallStats.message}
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor: summary.riskCount === 0 ? colors.safeSoft : colors.warningSoft,
                      alignSelf: 'flex-start',
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: summary.riskCount === 0 ? colors.safe : colors.warning,
                    }}
                  >
                    {summary.safeCount}/{courses.length} on track
                  </Text>
                </View>
              </View>

              {/* Progress bar + 75% marker */}
              <View>
                <View style={[styles.track, { backgroundColor: colors.subtle }]}>
                  <View
                    style={{
                      height: '100%',
                      width: `${Math.min(100, summary.overallPct)}%`,
                      backgroundColor: overallBarColor,
                      borderRadius: 99,
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: '75%',
                      top: 0,
                      bottom: 0,
                      width: 2,
                      backgroundColor: colors.textPrimary,
                      opacity: 0.5,
                    }}
                  />
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                    {summary.overallStats.eligibilityLabel}
                  </Text>
                  <Text style={{ fontSize: 11.5, color: colors.textMuted }}>75% target line</Text>
                </View>
              </View>

              {/* 3 Bento Stat Tiles */}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[
                  { label: 'Eligible ≥75%', count: eligibleCount, color: colors.safe },
                  { label: 'Condone 65–74%', count: condoneCount, color: colors.warning },
                  { label: 'Risk <65%', count: dangerCount, color: colors.danger },
                ].map((tile) => (
                  <View
                    key={tile.label}
                    style={[
                      styles.statTile,
                      { backgroundColor: colors.elevated, borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={{ fontSize: isNarrow ? 10 : 10.5, fontWeight: '600', color: colors.textMuted }}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {tile.label}
                    </Text>
                    <Text
                      style={{
                        fontSize: 19,
                        fontWeight: '800',
                        color: tile.color,
                        marginTop: 2,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {tile.count}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </FadeSlideView>

          {/* Today's Bunk Advisor */}
          <FadeSlideView delay={70} style={{ flex: isMedium ? 1 : undefined }}>
            <View
              style={[
                styles.panel,
                { backgroundColor: colors.surface, borderColor: colors.border, gap: 10, flex: 1 },
              ]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '700',
                    color: colors.textMuted,
                    textTransform: 'uppercase',
                    letterSpacing: 0.7,
                  }}
                >
                  Today’s Bunk Advisor
                </Text>
                <View style={[styles.badge, { backgroundColor: colors.subtle }]}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                    {todayAdvisor.length} {todayAdvisor.length === 1 ? 'class' : 'classes'}
                  </Text>
                </View>
              </View>

              {todayAdvisor.length === 0 ? (
                <View
                  style={{
                    flex: 1,
                    minHeight: 110,
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 18,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderStyle: 'dashed',
                    borderColor: colors.borderStrong,
                    backgroundColor: colors.elevated,
                  }}
                >
                  <Text style={{ fontSize: 13, color: colors.textMuted, textAlign: 'center' }}>
                    No classes scheduled today. Good day to relax or catch up.
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 8 }}>
                  {todayAdvisor.map((item, idx) => (
                    <View
                      key={`${item.event.courseCode}-${idx}`}
                      style={[
                        styles.advisorItem,
                        {
                          backgroundColor: colors.elevated,
                          borderColor: colors.border,
                          borderLeftColor: item.canSkip ? colors.safe : colors.danger,
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 7, flexWrap: 'wrap' }}>
                          <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.accent }}>
                            {formatTime12(parseCyberDate(item.event.start))}
                          </Text>
                          <Text
                            style={{ fontSize: 13.5, fontWeight: '700', color: colors.textPrimary, flex: 1 }}
                            numberOfLines={2}
                          >
                            {item.event.courseName}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>
                          {item.event.classRoom || 'Room TBA'} · {item.reason}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.badge,
                          { backgroundColor: item.canSkip ? colors.safeSoft : colors.dangerSoft },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: item.canSkip ? colors.safe : colors.danger,
                          }}
                        >
                          {item.canSkip ? 'Skip OK' : 'Attend'}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </FadeSlideView>
        </View>

        {/* Search & Filter Controls */}
        <View style={{ gap: 10 }}>
          <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Feather name="search" size={15} color={colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Filter subjects or course code..."
              placeholderTextColor={colors.textMuted}
              style={{ flex: 1, fontSize: 14, color: colors.textPrimary, paddingVertical: 0 }}
            />
            {search.length > 0 ? (
              <ScalePressable onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </ScalePressable>
            ) : null}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {(['all', 'safe', 'warning', 'danger'] as const).map((id) => {
              const active = filter === id;
              return (
                <ScalePressable
                  key={id}
                  onPress={() => setFilter(id)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? colors.accentSoft : colors.surface,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: '700',
                      color: active ? colors.accent : colors.textSecondary,
                      textTransform: 'capitalize',
                    }}
                  >
                    {id}
                  </Text>
                </ScalePressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Adaptive Subject Cards Grid */}
        {filteredCourses.length === 0 ? (
          <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border, alignItems: 'center', padding: 32 }]}>
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>
              No subjects match your filter.
            </Text>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: cardGap }}>
            {filteredCourses.map((course, idx) => {
              const detail = course.studentCourseCompDetails?.[0];
              if (!detail) return null;

              const offset = simOffsets[course.courseId];
              const present = (detail.presentLecture || 0) + (offset?.present || 0);
              const total = (detail.totalLecture || 0) + (offset?.total || 0);
              const target = targets[course.courseId] || 75;
              const stats = getAttendanceStats(present, total, target);
              const hasNote = Boolean(notesMap[course.courseId]);
              const statusColor =
                stats.status === 'safe'
                  ? colors.safe
                  : stats.status === 'warning'
                    ? colors.warning
                    : colors.danger;

              return (
                <FadeSlideView
                  key={course.courseId}
                  delay={Math.min(idx, 7) * 35}
                  style={{ width: cardWidth }}
                >
                  <View
                    style={[
                      styles.courseCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        borderTopColor: statusColor,
                      },
                    ]}
                  >
                    <ScalePressable onPress={() => onSelectCourse(course)}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                            <View style={[styles.badge, { backgroundColor: colors.subtle }]}>
                              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                                {course.courseCode}
                              </Text>
                            </View>
                            {hasNote ? <Feather name="file-text" size={12} color={colors.accent} /> : null}
                            {offset ? (
                              <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
                                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accent }}>
                                  +{offset.present}/{offset.total}
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          <Text
                            style={{
                              fontSize: 15.5,
                              fontWeight: '700',
                              color: colors.textPrimary,
                              lineHeight: 20,
                            }}
                          >
                            {course.courseName}
                          </Text>
                          <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 3 }}>
                            {detail.courseCompFacultyName}
                          </Text>
                        </View>

                        <View style={{ alignItems: 'flex-end' }}>
                          <Text
                            style={{
                              fontSize: 22,
                              fontWeight: '800',
                              color: statusColor,
                              fontVariant: ['tabular-nums'],
                              letterSpacing: -0.5,
                            }}
                          >
                            {stats.percentage.toFixed(1)}%
                          </Text>
                          <Text
                            style={{
                              fontSize: 12,
                              color: colors.textMuted,
                              fontVariant: ['tabular-nums'],
                              marginTop: 2,
                            }}
                          >
                            {present}/{total}
                          </Text>
                        </View>
                      </View>
                    </ScalePressable>

                    {/* Progress */}
                    <View style={[styles.track, { backgroundColor: colors.subtle, height: 6 }]}>
                      <View
                        style={{
                          height: '100%',
                          width: `${Math.min(100, stats.percentage)}%`,
                          backgroundColor: statusColor,
                          borderRadius: 99,
                        }}
                      />
                    </View>

                    {/* Guidance + Today Badge */}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <Text style={{ fontSize: 12.5, fontWeight: '700', color: statusColor, flex: 1 }}>
                        {stats.message}
                        {target !== 75 ? ` · Goal ${target}%` : ''}
                      </Text>
                      {renderTodayBadge(todayStatusMap[course.courseId])}
                    </View>

                    {/* Actions Footer */}
                    <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <ScalePressable
                          onPress={() => adjustSim(course.courseId, true)}
                          style={[styles.smallBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
                        >
                          <Feather name="plus" size={12} color={colors.safe} />
                          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textPrimary }}>
                            Attend
                          </Text>
                        </ScalePressable>
                        <ScalePressable
                          onPress={() => adjustSim(course.courseId, false)}
                          style={[styles.smallBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
                        >
                          <Feather name="minus" size={12} color={colors.danger} />
                          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textPrimary }}>
                            Bunk
                          </Text>
                        </ScalePressable>
                        {offset ? (
                          <ScalePressable
                            onPress={() => resetSim(course.courseId)}
                            style={[styles.smallBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
                          >
                            <Feather name="rotate-ccw" size={12} color={colors.textMuted} />
                          </ScalePressable>
                        ) : null}
                      </View>

                      <ScalePressable
                        onPress={() => onSelectCourse(course)}
                        style={[styles.smallBtn, { backgroundColor: colors.accentSoft, borderColor: colors.accent }]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.accent }}>
                          Lectures
                        </Text>
                        <Feather name="arrow-up-right" size={12} color={colors.accent} />
                      </ScalePressable>
                    </View>
                  </View>
                </FadeSlideView>
              );
            })}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  panel: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  track: {
    width: '100%',
    height: 8,
    borderRadius: 99,
    overflow: 'hidden',
    position: 'relative',
  },
  statTile: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  advisorItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderLeftWidth: 3,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
  },
  courseCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderTopWidth: 3,
    padding: 16,
    gap: 12,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 11,
    borderTopWidth: 1,
    gap: 6,
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
  },
});
