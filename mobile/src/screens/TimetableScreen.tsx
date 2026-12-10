import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FadeSlideView, LivePulseDot, ScalePressable } from '../components/MotionViews';
import { useResponsive } from '../hooks/useResponsive';
import { useTheme } from '../theme/ThemeContext';
import { TimetableEvent } from '../types';
import { formatTime12, getNextClassStatus, isSameDay, parseCyberDate } from '../utils/attendance';

interface TimetableScreenProps {
  schedule: TimetableEvent[];
  refreshing: boolean;
  onRefresh: () => void;
}

export function TimetableScreen({ schedule, refreshing, onRefresh }: TimetableScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, isMedium, isExpanded, gutter, maxWidth, gridCols } = useResponsive();

  const days = useMemo(() => {
    const arr: Date[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() + i);
      arr.push(d);
    }
    return arr;
  }, []);

  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
  const selectedDay = days[selectedDayIdx];

  const dayEvents = useMemo(() => {
    return schedule
      .filter((e) => e.type !== 'HOLIDAY' && isSameDay(parseCyberDate(e.start), selectedDay))
      .sort((a, b) => parseCyberDate(a.start).getTime() - parseCyberDate(b.start).getTime());
  }, [schedule, selectedDay]);

  const holidayEvent = useMemo(() => {
    return schedule.find(
      (e) => e.type === 'HOLIDAY' && isSameDay(parseCyberDate(e.start), selectedDay)
    );
  }, [schedule, selectedDay]);

  const weekdays = useMemo(() => days.filter((d) => d.getDay() !== 0 && d.getDay() !== 6), [days]);

  const railWidth = isExpanded ? 88 : 0;
  const availableWidth = Math.min(width - railWidth, maxWidth) - gutter * 2;
  const dayPillGap = 6;
  const dayPillWidth = isMedium
    ? (availableWidth - dayPillGap * 6) / 7
    : Math.max(58, (availableWidth - dayPillGap * 4) / 4.8);
  const weekCardGap = 12;
  const weekCardCols = isExpanded ? 3 : isMedium ? 2 : 1;
  const weekCardWidth =
    weekCardCols === 1
      ? availableWidth
      : (availableWidth - weekCardGap * (weekCardCols - 1)) / weekCardCols;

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
              <Text style={{ fontSize: 22, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.5 }}>
                Weekly Timetable
              </Text>
              <Text style={{ fontSize: 12.5, color: colors.textMuted, marginTop: 2 }}>
                Synced 7-day class schedule from CyberVidya
              </Text>
            </View>

            <View style={[styles.segmented, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
              <ScalePressable
                onPress={() => setViewMode('day')}
                style={[styles.segBtn, viewMode === 'day' && { backgroundColor: colors.surface }]}
              >
                <Feather name="list" size={13} color={viewMode === 'day' ? colors.textPrimary : colors.textMuted} />
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: viewMode === 'day' ? colors.textPrimary : colors.textMuted,
                  }}
                >
                  Day
                </Text>
              </ScalePressable>
              <ScalePressable
                onPress={() => setViewMode('week')}
                style={[styles.segBtn, viewMode === 'week' && { backgroundColor: colors.surface }]}
              >
                <Feather name="columns" size={13} color={viewMode === 'week' ? colors.textPrimary : colors.textMuted} />
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: viewMode === 'week' ? colors.textPrimary : colors.textMuted,
                  }}
                >
                  Week
                </Text>
              </ScalePressable>
            </View>
          </View>
        </FadeSlideView>

        {viewMode === 'week' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: weekCardGap }}>
            {weekdays.map((d, wIdx) => {
              const evs = schedule
                .filter((e) => e.type !== 'HOLIDAY' && isSameDay(parseCyberDate(e.start), d))
                .sort((a, b) => parseCyberDate(a.start).getTime() - parseCyberDate(b.start).getTime());
              const isToday = isSameDay(d, new Date());

              return (
                <FadeSlideView key={d.toISOString()} delay={wIdx * 35} style={{ width: weekCardWidth }}>
                  <View
                    style={[
                      styles.panel,
                      {
                        backgroundColor: colors.surface,
                        borderColor: isToday ? colors.accent : colors.border,
                        gap: 10,
                      },
                    ]}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingBottom: 8,
                        borderBottomWidth: 1,
                        borderBottomColor: colors.border,
                      }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '700', color: colors.textPrimary }}>
                        {d.toLocaleDateString('en-IN', {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                        })}
                      </Text>
                      {isToday ? (
                        <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accent }}>
                            Today
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {evs.length === 0 ? (
                      <Text style={{ fontSize: 12.5, color: colors.textMuted, paddingVertical: 14 }}>
                        No classes
                      </Text>
                    ) : (
                      evs.map((ev, idx) => (
                        <View
                          key={idx}
                          style={{
                            padding: 10,
                            borderRadius: 11,
                            backgroundColor: colors.elevated,
                            borderWidth: 1,
                            borderColor: colors.border,
                          }}
                        >
                          <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.accent }}>
                            {formatTime12(parseCyberDate(ev.start))}
                          </Text>
                          <Text
                            style={{ fontSize: 13.5, fontWeight: '700', color: colors.textPrimary, marginTop: 2 }}
                          >
                            {ev.courseName || ev.title}
                          </Text>
                          <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 3 }}>
                            {ev.courseCode} · {ev.classRoom || 'Room TBA'}
                          </Text>
                        </View>
                      ))
                    )}
                  </View>
                </FadeSlideView>
              );
            })}
          </View>
        ) : (
          <>
            {/* 7-day Strip */}
            <ScrollView
              horizontal={!isMedium}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: dayPillGap }}
            >
              {days.map((d, idx) => {
                const active = idx === selectedDayIdx;
                const count = schedule.filter(
                  (e) => e.type !== 'HOLIDAY' && isSameDay(parseCyberDate(e.start), d)
                ).length;

                return (
                  <ScalePressable
                    key={d.toISOString()}
                    onPress={() => setSelectedDayIdx(idx)}
                    style={[
                      styles.dayPill,
                      {
                        width: dayPillWidth,
                        backgroundColor: active ? colors.accentSoft : colors.surface,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: '700',
                        textTransform: 'uppercase',
                        color: active ? colors.accent : colors.textMuted,
                      }}
                    >
                      {idx === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' })}
                    </Text>
                    <Text
                      style={{
                        fontSize: 18,
                        fontWeight: '800',
                        color: colors.textPrimary,
                        marginVertical: 2,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {d.getDate()}
                    </Text>
                    <Text style={{ fontSize: 10.5, color: colors.textMuted }}>
                      {count} cls
                    </Text>
                  </ScalePressable>
                );
              })}
            </ScrollView>

            {/* Day Classes */}
            {holidayEvent ? (
              <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border, alignItems: 'center', padding: 36 }]}>
                <View style={[styles.badge, { backgroundColor: colors.safeSoft, marginBottom: 8 }]}>
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.safe }}>Holiday</Text>
                </View>
                <Text style={{ fontSize: 17, fontWeight: '800', color: colors.textPrimary }}>
                  {holidayEvent.title || 'Campus Holiday'}
                </Text>
                <Text style={{ fontSize: 13, color: colors.textMuted, marginTop: 4 }}>
                  {holidayEvent.content}
                </Text>
              </View>
            ) : dayEvents.length === 0 ? (
              <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border, alignItems: 'center', padding: 38, gap: 8 }]}>
                <Ionicons name="calendar-outline" size={30} color={colors.textMuted} />
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.textPrimary }}>
                  No Classes Scheduled
                </Text>
                <Text style={{ fontSize: 13, color: colors.textMuted }}>
                  {selectedDay.toLocaleDateString('en-IN', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'short',
                  })}{' '}
                  is free.
                </Text>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {dayEvents.map((ev, i) => {
                  const start = parseCyberDate(ev.start);
                  const end = parseCyberDate(ev.end);
                  const status = selectedDayIdx === 0 ? getNextClassStatus(ev) : 'upcoming';
                  const isLive = status === 'live';
                  const stripeColor = isLive
                    ? colors.safe
                    : status === 'done'
                      ? colors.borderStrong
                      : colors.accent;

                  return (
                    <FadeSlideView
                      key={`${selectedDay.toISOString()}-${ev.courseCode}-${i}`}
                      delay={Math.min(i, 7) * 35}
                      style={{ width: gridCols >= 2 ? (availableWidth - 12) / 2 : availableWidth }}
                    >
                      <View
                        style={[
                          styles.classCard,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            borderLeftColor: stripeColor,
                            opacity: status === 'done' ? 0.65 : 1,
                          },
                        ]}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Feather name="clock" size={13} color={colors.accent} />
                            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>
                              {formatTime12(start)} – {formatTime12(end)}
                            </Text>
                          </View>

                          <View style={{ flexDirection: 'row', gap: 6 }}>
                            {ev.courseCode ? (
                              <View style={[styles.badge, { backgroundColor: colors.subtle }]}>
                                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                                  {ev.courseCode}
                                </Text>
                              </View>
                            ) : null}
                            {isLive ? (
                              <View style={[styles.badge, { backgroundColor: colors.safeSoft, flexDirection: 'row', alignItems: 'center', gap: 5 }]}>
                                <LivePulseDot color={colors.safe} />
                                <Text style={{ fontSize: 11, fontWeight: '800', color: colors.safe }}>
                                  LIVE
                                </Text>
                              </View>
                            ) : status === 'done' ? (
                              <View style={[styles.badge, { backgroundColor: colors.subtle }]}>
                                <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textMuted }}>
                                  Done
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        </View>

                        <Text style={{ fontSize: 15.5, fontWeight: '700', color: colors.textPrimary, marginTop: 6 }}>
                          {ev.courseName || ev.title}
                        </Text>

                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 6 }}>
                          {ev.facultyName ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                              <Feather name="user" size={12} color={colors.textMuted} />
                              <Text style={{ fontSize: 12, color: colors.textMuted }}>
                                {ev.facultyName}
                              </Text>
                            </View>
                          ) : null}
                          {ev.classRoom ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                              <Feather name="map-pin" size={12} color={colors.textMuted} />
                              <Text style={{ fontSize: 12, color: colors.textMuted }}>
                                {ev.classRoom}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                    </FadeSlideView>
                  );
                })}
              </View>
            )}
          </>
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
    flexWrap: 'wrap',
  },
  segmented: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 11,
    borderWidth: 1,
    gap: 2,
  },
  segBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
  },
  panel: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  dayPill: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  classCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderLeftWidth: 3.5,
    padding: 14,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
});
