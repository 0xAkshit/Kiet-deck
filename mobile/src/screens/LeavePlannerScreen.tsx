import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FadeSlideView, ScalePressable } from '../components/MotionViews';
import { useResponsive } from '../hooks/useResponsive';
import { useTheme } from '../theme/ThemeContext';
import { RegisteredCourse, TimetableEvent } from '../types';
import { getAttendanceStats, parseCyberDate } from '../utils/attendance';

interface LeavePlannerScreenProps {
  courses: RegisteredCourse[];
  schedule: TimetableEvent[];
  targets: Record<number, number>;
  refreshing: boolean;
  onRefresh: () => void;
}

export function LeavePlannerScreen({
  courses,
  schedule,
  targets,
  refreshing,
  onRefresh,
}: LeavePlannerScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, isExpanded, gridCols, calendarCols, gutter, maxWidth } = useResponsive();

  const days = useMemo(() => {
    const arr: Date[] = [];
    for (let i = 0; i < 14; i++) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() + i);
      arr.push(d);
    }
    return arr;
  }, []);

  const [startDate, setStartDate] = useState<Date>(days[0]);
  const [endDate, setEndDate] = useState<Date | null>(days[1]);

  const handleDayClick = (d: Date) => {
    if (!endDate || d < startDate) {
      setStartDate(d);
      setEndDate(null);
    } else if (startDate && !endDate) {
      setEndDate(d);
    } else {
      setStartDate(d);
      setEndDate(null);
    }
  };

  const applyPreset = (numDays: number) => {
    setStartDate(days[0]);
    setEndDate(days[Math.min(days.length - 1, numDays - 1)]);
  };

  const weekdayMap = useMemo(() => {
    const map: Record<number, Record<string, number>> = {};
    schedule.forEach((ev) => {
      if (!ev.courseCode || ev.type === 'HOLIDAY') return;
      const d = parseCyberDate(ev.start);
      const dow = d.getDay();
      if (!map[dow]) map[dow] = {};
      const code = ev.courseCode.trim().toUpperCase();
      map[dow][code] = (map[dow][code] || 0) + 1;
    });
    return map;
  }, [schedule]);

  const effectiveEnd = endDate || startDate;

  const missedByCode = useMemo(() => {
    const missed: Record<string, number> = {};
    const cur = new Date(startDate);
    while (cur <= effectiveEnd) {
      const daySlots = weekdayMap[cur.getDay()];
      if (daySlots) {
        Object.entries(daySlots).forEach(([code, cnt]) => {
          missed[code] = (missed[code] || 0) + cnt;
        });
      }
      cur.setDate(cur.getDate() + 1);
    }
    return missed;
  }, [startDate, effectiveEnd, weekdayMap]);

  const projections = useMemo(() => {
    return courses.map((course) => {
      const code = course.courseCode.trim().toUpperCase();
      const missedCount = missedByCode[code] || 0;
      const detail = course.studentCourseCompDetails?.[0];
      const present = detail?.presentLecture || 0;
      const total = detail?.totalLecture || 0;
      const target = targets[course.courseId] || 75;

      const current = getAttendanceStats(present, total, target);
      const projected = getAttendanceStats(present, total + missedCount, target);

      return {
        course,
        present,
        total,
        missedCount,
        target,
        currentPct: current.percentage,
        projectedPct: projected.percentage,
        recoveryNeeded: projected.mustAttend,
      };
    });
  }, [courses, missedByCode, targets]);

  const totalMissedLectures = projections.reduce((acc, p) => acc + p.missedCount, 0);
  const dangerList = projections.filter((p) => p.projectedPct < p.target);
  const cautionList = projections.filter(
    (p) => p.projectedPct >= p.target && p.projectedPct < p.target + 5
  );

  const verdict =
    dangerList.length > 0
      ? {
          bg: colors.dangerSoft,
          border: colors.danger,
          fg: colors.danger,
          icon: 'alert-circle' as const,
          title: `Risk Alert: ${dangerList.length} subject(s) drop below target`,
          detail: `Affected: ${dangerList.map((d) => d.course.courseCode).join(', ')}. Consider partial attendance.`,
        }
      : cautionList.length > 0
        ? {
            bg: colors.warningSoft,
            border: colors.warning,
            fg: colors.warning,
            icon: 'warning' as const,
            title: 'Borderline Safe',
            detail: `All stay above target, though ${cautionList.map((c) => c.course.courseCode).join(', ')} sit within 5%.`,
          }
        : {
            bg: colors.safeSoft,
            border: colors.safe,
            fg: colors.safe,
            icon: 'checkmark-circle' as const,
            title: 'Safe to Take Leave',
            detail: 'All subjects stay comfortably above your attendance target.',
          };

  const railWidth = isExpanded ? 88 : 0;
  const availableWidth = Math.min(width - railWidth, maxWidth) - gutter * 2;
  const cardGap = 12;
  const cardWidth =
    gridCols === 1 ? availableWidth : (availableWidth - cardGap * (gridCols - 1)) / gridCols;

  const calInnerWidth = availableWidth - 32;
  const calGap = 8;
  const calTileWidth = (calInnerWidth - calGap * (calendarCols - 1)) / calendarCols;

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
        {/* Header & Presets */}
        <FadeSlideView>
          <View style={{ gap: 10 }}>
            <View>
              <Text style={{ fontSize: 22, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.5 }}>
                Leave & Trip Impact
              </Text>
              <Text style={{ fontSize: 12.5, color: colors.textMuted, marginTop: 2 }}>
                Select dates to compute exact missed lectures and recovery needs
              </Text>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {[
                { label: 'Today', days: 1 },
                { label: '2 Days', days: 2 },
                { label: '3 Days', days: 3 },
                { label: '5 Days', days: 5 },
              ].map((p) => (
                <ScalePressable
                  key={p.label}
                  onPress={() => applyPreset(p.days)}
                  style={[styles.presetBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.textPrimary }}>
                    {p.label}
                  </Text>
                </ScalePressable>
              ))}
            </ScrollView>
          </View>
        </FadeSlideView>

        {/* 14-Day Calendar */}
        <FadeSlideView delay={35}>
          <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border, gap: 12 }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <Feather name="send" size={14} color={colors.accent} />
                <Text style={{ fontSize: 14, fontWeight: '700', color: colors.textPrimary }}>
                  14-Day Calendar
                </Text>
              </View>
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.textMuted }}>
                {startDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} →{' '}
                {effectiveEnd.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} (
                {totalMissedLectures} missed)
              </Text>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: calGap }}>
              {days.map((d) => {
                const isStart = d.getTime() === startDate.getTime();
                const isEnd = endDate ? d.getTime() === endDate.getTime() : false;
                const inRange = endDate ? d > startDate && d < endDate : false;
                const isSelected = isStart || isEnd;

                return (
                  <ScalePressable
                    key={d.toISOString()}
                    onPress={() => handleDayClick(d)}
                    style={[
                      styles.calTile,
                      {
                        width: calTileWidth,
                        backgroundColor: isSelected
                          ? colors.accentBg
                          : inRange
                            ? colors.accentSoft
                            : colors.elevated,
                        borderColor: isSelected || inRange ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: '600',
                        color: isSelected ? '#FFFFFF' : colors.textMuted,
                      }}
                    >
                      {d.toLocaleDateString('en-US', { month: 'short' })}
                    </Text>
                    <Text
                      style={{
                        fontSize: 17,
                        fontWeight: '800',
                        color: isSelected ? '#FFFFFF' : colors.textPrimary,
                        marginVertical: 1,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {d.getDate()}
                    </Text>
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: '600',
                        color: isSelected ? '#FFFFFF' : colors.textMuted,
                      }}
                    >
                      {d.toLocaleDateString('en-US', { weekday: 'short' })}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          </View>
        </FadeSlideView>

        {/* Verdict Banner */}
        <FadeSlideView delay={65}>
          <View
            style={[
              styles.verdictBox,
              { backgroundColor: verdict.bg, borderColor: verdict.border },
            ]}
          >
            <Ionicons name={verdict.icon} size={22} color={verdict.fg} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14.5, fontWeight: '800', color: colors.textPrimary }}>
                {verdict.title}
              </Text>
              <Text style={{ fontSize: 12.5, color: colors.textSecondary, marginTop: 2, lineHeight: 18 }}>
                {verdict.detail}
              </Text>
            </View>
          </View>
        </FadeSlideView>

        {/* Impact Projections */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: cardGap }}>
          {projections.map((item, idx) => {
            const drop = item.currentPct - item.projectedPct;
            const statusColor =
              item.projectedPct >= item.target
                ? colors.safe
                : item.projectedPct >= item.target - 10
                  ? colors.warning
                  : colors.danger;

            return (
              <FadeSlideView
                key={item.course.courseId}
                delay={Math.min(idx, 7) * 30}
                style={{ width: cardWidth }}
              >
                <View
                  style={[
                    styles.panel,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      borderTopWidth: 3,
                      borderTopColor: statusColor,
                      gap: 10,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <View style={[styles.badge, { backgroundColor: colors.subtle, alignSelf: 'flex-start' }]}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                          {item.course.courseCode}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginTop: 6 }}>
                        {item.course.courseName}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.badge,
                        { backgroundColor: item.missedCount > 0 ? colors.warningSoft : colors.subtle },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: '700',
                          color: item.missedCount > 0 ? colors.warning : colors.textMuted,
                        }}
                      >
                        -{item.missedCount}
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                    <Text
                      style={{
                        fontSize: 13.5,
                        color: colors.textMuted,
                        textDecorationLine: drop > 0 ? 'line-through' : 'none',
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {item.currentPct.toFixed(1)}%
                    </Text>
                    <Text style={{ color: colors.textMuted }}>→</Text>
                    <Text
                      style={{
                        fontSize: 21,
                        fontWeight: '800',
                        color: statusColor,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {item.projectedPct.toFixed(1)}%
                    </Text>
                    {drop > 0 ? (
                      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.danger }}>
                        (-{drop.toFixed(1)}%)
                      </Text>
                    ) : null}
                  </View>

                  <View style={[styles.track, { backgroundColor: colors.subtle }]}>
                    <View
                      style={{
                        height: '100%',
                        width: `${Math.min(100, item.projectedPct)}%`,
                        backgroundColor: statusColor,
                        borderRadius: 99,
                      }}
                    />
                  </View>

                  <Text style={{ fontSize: 12, color: colors.textMuted }}>
                    {item.recoveryNeeded > 0
                      ? `Recovery: attend next ${item.recoveryNeeded} straight classes for ${item.target}%.`
                      : `Stays above ${item.target}% (${item.present}/${item.total + item.missedCount}).`}
                  </Text>
                </View>
              </FadeSlideView>
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  presetBtn: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  panel: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  calTile: {
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
  },
  verdictBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  track: {
    width: '100%',
    height: 6,
    borderRadius: 99,
    overflow: 'hidden',
  },
});
