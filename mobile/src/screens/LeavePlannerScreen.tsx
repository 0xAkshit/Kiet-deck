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

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function dateKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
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
  const { width, isExpanded, isNarrow, gridCols, gutter, maxWidth } = useResponsive();

  const today = useMemo(() => startOfDay(new Date()), []);
  const minMonth = useMemo(() => new Date(today.getFullYear(), today.getMonth(), 1), [today]);

  const [startDate, setStartDate] = useState<Date>(() => today);
  const [endDate, setEndDate] = useState<Date>(() => addDays(today, 1));
  const [pickingField, setPickingField] = useState<'from' | 'to'>('from');
  const [viewMonth, setViewMonth] = useState<Date>(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );

  const canGoPrevMonth =
    viewMonth.getFullYear() > minMonth.getFullYear() ||
    (viewMonth.getFullYear() === minMonth.getFullYear() &&
      viewMonth.getMonth() > minMonth.getMonth());

  const shiftMonth = (delta: number) => {
    const next = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + delta, 1);
    if (next < minMonth) return;
    setViewMonth(next);
  };

  const focusField = (field: 'from' | 'to') => {
    setPickingField(field);
    const target = field === 'from' ? startDate : endDate;
    setViewMonth(new Date(target.getFullYear(), target.getMonth(), 1));
  };

  const handleCalendarDayPress = (picked: Date) => {
    if (picked < today) return;

    if (pickingField === 'from') {
      setStartDate(picked);
      if (endDate < picked) {
        setEndDate(picked);
      }
      setPickingField('to');
      return;
    }

    // Picking 'to' date
    if (picked < startDate) {
      // User tapped an earlier date: promote it to From Date and keep asking for To Date
      setStartDate(picked);
      setEndDate(picked);
      setPickingField('to');
    } else {
      setEndDate(picked);
      setPickingField('from');
    }
  };

  const calendarWeeks = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: (Date | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(new Date(year, month, day));
    }
    while (cells.length % 7 !== 0) cells.push(null);

    const rows: (Date | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [viewMonth]);

  const { weekdayMap, holidayKeys } = useMemo(() => {
    const map: Record<number, Record<string, number>> = {};
    const holidays = new Set<string>();

    schedule.forEach((ev) => {
      const d = parseCyberDate(ev.start);
      if (ev.type === 'HOLIDAY') {
        holidays.add(dateKey(startOfDay(d)));
        return;
      }
      if (!ev.courseCode) return;
      const dow = d.getDay();
      if (!map[dow]) map[dow] = {};
      const code = ev.courseCode.trim().toUpperCase();
      map[dow][code] = (map[dow][code] || 0) + 1;
    });

    return { weekdayMap: map, holidayKeys: holidays };
  }, [schedule]);

  const daySpanCount = useMemo(() => {
    const diffMs = startOfDay(endDate).getTime() - startOfDay(startDate).getTime();
    return Math.max(1, Math.round(diffMs / 86400000) + 1);
  }, [startDate, endDate]);

  const missedByCode = useMemo(() => {
    const missed: Record<string, number> = {};
    let cur = startOfDay(startDate);
    const limitEnd = startOfDay(endDate);
    let steps = 0;

    while (cur <= limitEnd && steps < 366) {
      if (!holidayKeys.has(dateKey(cur))) {
        const daySlots = weekdayMap[cur.getDay()];
        if (daySlots) {
          Object.entries(daySlots).forEach(([code, cnt]) => {
            missed[code] = (missed[code] || 0) + cnt;
          });
        }
      }
      cur = addDays(cur, 1);
      steps++;
    }
    return missed;
  }, [startDate, endDate, weekdayMap, holidayKeys]);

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

  const startMs = startDate.getTime();
  const endMs = endDate.getTime();
  const todayMs = today.getTime();

  return (
    <ScrollView
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
      }
      contentContainerStyle={{
        paddingHorizontal: gutter,
        paddingTop: 14,
        paddingBottom: isExpanded ? 32 : 24,
        alignItems: 'center',
      }}
    >
      <View style={{ width: '100%', maxWidth, gap: 16 }}>
        {/* Header */}
        <FadeSlideView>
          <View>
            <Text style={{ fontSize: 22, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.5 }}>
              Leave & Trip Impact
            </Text>
            <Text style={{ fontSize: 12.5, color: colors.textMuted, marginTop: 2 }}>
              Choose From Date and To Date to see exact missed classes & recovery plan
            </Text>
          </View>
        </FadeSlideView>

        {/* From Date -> To Date Selector & Month Calendar */}
        <FadeSlideView delay={35}>
          <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border, gap: 14 }]}>
            {/* From / To interactive date cards */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ScalePressable
                onPress={() => focusField('from')}
                style={[
                  styles.dateBox,
                  {
                    backgroundColor: pickingField === 'from' ? colors.accentSoft : colors.elevated,
                    borderColor: pickingField === 'from' ? colors.accent : colors.border,
                  },
                ]}
              >
                <View style={styles.dateLabelRow}>
                  <Feather
                    name="calendar"
                    size={12}
                    color={pickingField === 'from' ? colors.accent : colors.textMuted}
                  />
                  <Text
                    style={{
                      fontSize: 10.5,
                      fontWeight: '800',
                      letterSpacing: 0.6,
                      color: pickingField === 'from' ? colors.accent : colors.textMuted,
                    }}
                  >
                    FROM DATE
                  </Text>
                </View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={{ fontSize: isNarrow ? 14 : 15.5, fontWeight: '800', color: colors.textPrimary }}
                >
                  {startDate.toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </Text>
                <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                  {startDate.toLocaleDateString('en-US', { weekday: 'long' })}
                </Text>
              </ScalePressable>

              <Feather name="arrow-right" size={16} color={colors.textMuted} />

              <ScalePressable
                onPress={() => focusField('to')}
                style={[
                  styles.dateBox,
                  {
                    backgroundColor: pickingField === 'to' ? colors.accentSoft : colors.elevated,
                    borderColor: pickingField === 'to' ? colors.accent : colors.border,
                  },
                ]}
              >
                <View style={styles.dateLabelRow}>
                  <Feather
                    name="calendar"
                    size={12}
                    color={pickingField === 'to' ? colors.accent : colors.textMuted}
                  />
                  <Text
                    style={{
                      fontSize: 10.5,
                      fontWeight: '800',
                      letterSpacing: 0.6,
                      color: pickingField === 'to' ? colors.accent : colors.textMuted,
                    }}
                  >
                    TO DATE
                  </Text>
                </View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={{ fontSize: isNarrow ? 14 : 15.5, fontWeight: '800', color: colors.textPrimary }}
                >
                  {endDate.toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </Text>
                <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                  {endDate.toLocaleDateString('en-US', { weekday: 'long' })}
                </Text>
              </ScalePressable>
            </View>

            {/* Step prompt */}
            <View
              style={[
                styles.promptBar,
                { backgroundColor: colors.elevated, borderColor: colors.border },
              ]}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary, flex: 1 }}>
                {pickingField === 'from'
                  ? 'Tap any date below to set From Date'
                  : 'Now tap an end date below for To Date'}
              </Text>
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.accent }}>
                {daySpanCount} {daySpanCount === 1 ? 'day' : 'days'} · {totalMissedLectures} missed
              </Text>
            </View>

            {/* Month switcher */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <ScalePressable
                disabled={!canGoPrevMonth}
                onPress={() => shiftMonth(-1)}
                style={[
                  styles.monthNavBtn,
                  {
                    backgroundColor: colors.elevated,
                    borderColor: colors.border,
                    opacity: canGoPrevMonth ? 1 : 0.35,
                  },
                ]}
              >
                <Feather name="chevron-left" size={16} color={colors.textPrimary} />
              </ScalePressable>

              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.textPrimary }}>
                {viewMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
              </Text>

              <ScalePressable
                onPress={() => shiftMonth(1)}
                style={[
                  styles.monthNavBtn,
                  { backgroundColor: colors.elevated, borderColor: colors.border },
                ]}
              >
                <Feather name="chevron-right" size={16} color={colors.textPrimary} />
              </ScalePressable>
            </View>

            {/* Weekday headers */}
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {WEEKDAYS.map((w) => (
                <View key={w} style={{ flex: 1, alignItems: 'center', paddingBottom: 2 }}>
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: w === 'Sun' ? colors.danger : colors.textMuted,
                    }}
                  >
                    {w}
                  </Text>
                </View>
              ))}
            </View>

            {/* 7-column month grid */}
            <View style={{ gap: 5 }}>
              {calendarWeeks.map((week, rowIdx) => (
                <View key={`row-${rowIdx}`} style={{ flexDirection: 'row', gap: 4 }}>
                  {week.map((d, colIdx) => {
                    if (!d) {
                      return <View key={`empty-${rowIdx}-${colIdx}`} style={{ flex: 1, height: 40 }} />;
                    }

                    const dMs = d.getTime();
                    const isPast = dMs < todayMs;
                    const isToday = dMs === todayMs;
                    const isStart = dMs === startMs;
                    const isEnd = dMs === endMs;
                    const isSelected = isStart || isEnd;
                    const inRange = dMs > startMs && dMs < endMs;

                    return (
                      <ScalePressable
                        key={dateKey(d)}
                        disabled={isPast}
                        onPress={() => handleCalendarDayPress(d)}
                        style={[
                          styles.calCell,
                          {
                            backgroundColor: isSelected
                              ? colors.accentBg
                              : inRange
                                ? colors.accentSoft
                                : colors.elevated,
                            borderColor: isSelected || inRange
                              ? colors.accent
                              : isToday
                                ? colors.borderStrong
                                : colors.border,
                            opacity: isPast ? 0.28 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 14,
                            fontWeight: isSelected ? '800' : '600',
                            color: isSelected
                              ? '#FFFFFF'
                              : d.getDay() === 0
                                ? colors.textMuted
                                : colors.textPrimary,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {d.getDate()}
                        </Text>
                        {isToday && !isSelected ? (
                          <View
                            style={{
                              width: 4,
                              height: 4,
                              borderRadius: 2,
                              backgroundColor: colors.accent,
                              marginTop: 1,
                            }}
                          />
                        ) : null}
                      </ScalePressable>
                    );
                  })}
                </View>
              ))}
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
  panel: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  dateBox: {
    flex: 1,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3,
  },
  dateLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  promptBar: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  monthNavBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calCell: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
