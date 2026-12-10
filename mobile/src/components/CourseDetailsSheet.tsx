import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useResponsive } from '../hooks/useResponsive';
import { getLectureWiseAttendance } from '../services/api';
import { useTheme } from '../theme/ThemeContext';
import { Lecture, RegisteredCourse } from '../types';
import { getAttendanceStats, getCourseNote, saveCourseNote } from '../utils/attendance';
import { AttendanceRing } from './AttendanceRing';
import { FadeSlideView, ScalePressable, SkeletonBox } from './MotionViews';

interface CourseDetailsSheetProps {
  course: RegisteredCourse | null;
  targetPct: number;
  onUpdateTarget: (courseId: number, nextTarget: number) => void;
  onNoteSaved?: (courseId: number, note: string) => void;
  onClose: () => void;
}

export function CourseDetailsSheet({
  course,
  targetPct,
  onUpdateTarget,
  onNoteSaved,
  onClose,
}: CourseDetailsSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { isMedium, height } = useResponsive();

  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | 'PRESENT' | 'ABSENT'>('ALL');
  const [draftTarget, setDraftTarget] = useState(String(targetPct));
  const [note, setNote] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);

  const detail = course?.studentCourseCompDetails?.[0];
  const present = detail?.presentLecture || 0;
  const total = detail?.totalLecture || 0;
  const stats = getAttendanceStats(present, total, targetPct);

  useEffect(() => {
    if (!course) return;
    setDraftTarget(String(targetPct));
    setFilter('ALL');
    setNoteSaved(false);
    getCourseNote(course.courseId).then(setNote);

    let active = true;
    const load = async () => {
      if (!detail) {
        setLectures([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      const data = await getLectureWiseAttendance({
        studentId: course.studentId,
        courseId: course.courseId,
        courseCompId: detail.courseCompId,
      });
      if (active) {
        const sorted = [...data].sort(
          (a, b) => new Date(b.planLecDate).getTime() - new Date(a.planLecDate).getTime()
        );
        setLectures(sorted);
        setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [course, detail, targetPct]);

  if (!course) return null;

  const filtered = lectures.filter((l) => (filter === 'ALL' ? true : l.attendance === filter));

  const applyTarget = (val: number) => {
    const clamped = Math.max(50, Math.min(99, val));
    setDraftTarget(String(clamped));
    onUpdateTarget(course.courseId, clamped);
  };

  const handleSaveNote = async () => {
    await saveCourseNote(course.courseId, note);
    onNoteSaved?.(course.courseId, note);
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 1600);
  };

  return (
    <Modal
      visible={Boolean(course)}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.backdrop,
          {
            backgroundColor: colors.backdrop,
            justifyContent: isMedium ? 'center' : 'flex-end',
            padding: isMedium ? 24 : 0,
          },
        ]}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderStrong,
              maxHeight: Math.round(height * (isMedium ? 0.86 : 0.9)),
              maxWidth: isMedium ? 640 : undefined,
              borderRadius: isMedium ? 22 : 24,
              borderBottomLeftRadius: isMedium ? 22 : 0,
              borderBottomRightRadius: isMedium ? 22 : 0,
              paddingBottom: isMedium ? 16 : Math.max(16, insets.bottom),
            },
          ]}
        >
          {!isMedium && (
            <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 4 }}>
              <View style={{ width: 38, height: 4, borderRadius: 99, backgroundColor: colors.borderStrong }} />
            </View>
          )}

          {/* Header */}
          <View style={[styles.headerRow, { borderBottomColor: colors.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1 }}>
              <AttendanceRing percentage={stats.percentage} size={60} strokeWidth={6} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
                  <View style={[styles.pill, { backgroundColor: colors.subtle }]}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                      {course.courseCode}
                    </Text>
                  </View>
                  <View style={[styles.pill, { backgroundColor: colors.subtle }]}>
                    <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textSecondary }}>
                      {stats.eligibilityLabel}
                    </Text>
                  </View>
                </View>
                <Text
                  style={{ fontSize: 16, fontWeight: '700', color: colors.textPrimary, lineHeight: 21 }}
                  numberOfLines={2}
                >
                  {course.courseName}
                </Text>
                {detail?.courseCompFacultyName ? (
                  <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                    {detail.courseCompFacultyName}
                  </Text>
                ) : null}
              </View>
            </View>

            <ScalePressable
              onPress={onClose}
              style={[
                styles.closeBtn,
                { backgroundColor: colors.elevated, borderColor: colors.border },
              ]}
            >
              <Ionicons name="close" size={18} color={colors.textPrimary} />
            </ScalePressable>
          </View>

          {/* Summary & Target Row */}
          <View
            style={[
              styles.sectionBar,
              { backgroundColor: colors.elevated, borderBottomColor: colors.border },
            ]}
          >
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textPrimary, flex: 1 }}>
              {stats.message} ·{' '}
              <Text style={{ fontVariant: ['tabular-nums'], color: colors.textSecondary }}>
                {present}/{total}
              </Text>
            </Text>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Feather name="target" size={14} color={colors.accent} />
              <Text style={{ fontSize: 12, color: colors.textMuted }}>Goal</Text>
              <ScalePressable
                onPress={() => applyTarget((Number(draftTarget) || targetPct) - 5)}
                style={[styles.stepBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>-</Text>
              </ScalePressable>
              <TextInput
                keyboardType="number-pad"
                value={draftTarget}
                onChangeText={setDraftTarget}
                onEndEditing={() => applyTarget(Number(draftTarget) || 75)}
                style={[
                  styles.targetInput,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <ScalePressable
                onPress={() => applyTarget((Number(draftTarget) || targetPct) + 5)}
                style={[styles.stepBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>+</Text>
              </ScalePressable>
            </View>
          </View>

          {/* Note Input */}
          <View style={[styles.sectionBar, { borderBottomColor: colors.border, gap: 8 }]}>
            <Feather name="edit-3" size={14} color={colors.textMuted} />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Quick note or reminder..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.noteInput,
                {
                  backgroundColor: colors.elevated,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
              ]}
            />
            <ScalePressable
              onPress={handleSaveNote}
              style={[
                styles.saveBtn,
                {
                  backgroundColor: noteSaved ? colors.safeSoft : colors.accentSoft,
                  borderColor: noteSaved ? colors.safe : colors.accent,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '700',
                  color: noteSaved ? colors.safe : colors.accent,
                }}
              >
                {noteSaved ? 'Saved' : 'Save'}
              </Text>
            </ScalePressable>
          </View>

          {/* Filter & Streak */}
          <View style={[styles.sectionBar, { borderBottomColor: colors.border, gap: 10 }]}>
            <View style={[styles.segmented, { backgroundColor: colors.subtle }]}>
              {(['ALL', 'PRESENT', 'ABSENT'] as const).map((tab) => {
                const active = filter === tab;
                const count =
                  tab === 'ALL'
                    ? lectures.length
                    : lectures.filter((l) => l.attendance === tab).length;
                return (
                  <ScalePressable
                    key={tab}
                    onPress={() => setFilter(tab)}
                    style={[
                      styles.segmentedBtn,
                      active && { backgroundColor: colors.surface },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active ? colors.textPrimary : colors.textMuted,
                      }}
                    >
                      {tab === 'ALL' ? 'All' : tab === 'PRESENT' ? 'Present' : 'Absent'} ({count})
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>

            {lectures.length > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                {lectures.slice(0, 10).map((l, idx) => (
                  <View
                    key={idx}
                    style={{
                      width: 5,
                      height: 14,
                      borderRadius: 2,
                      backgroundColor: l.attendance === 'PRESENT' ? colors.safe : colors.danger,
                    }}
                  />
                ))}
              </View>
            )}
          </View>

          {/* Lecture Log */}
          <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
            {loading ? (
              <View style={{ gap: 8 }}>
                {[0, 1, 2, 3].map((k) => (
                  <SkeletonBox key={k} height={58} borderRadius={12} />
                ))}
              </View>
            ) : filtered.length === 0 ? (
              <Text style={{ textAlign: 'center', paddingVertical: 32, color: colors.textMuted }}>
                No lecture records for this filter.
              </Text>
            ) : (
              filtered.map((lec, idx) => {
                const isPresent = lec.attendance === 'PRESENT';
                const d = new Date(`${lec.planLecDate}T12:00:00`);
                const dateLabel = Number.isNaN(d.getTime())
                  ? lec.planLecDate
                  : d.toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    });

                return (
                  <FadeSlideView key={`${lec.planLecDate}-${idx}`} delay={Math.min(idx, 8) * 30}>
                    <View
                      style={[
                        styles.lectureRow,
                        { backgroundColor: colors.elevated, borderColor: colors.border },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            fontSize: 13.5,
                            fontWeight: '600',
                            color: colors.textPrimary,
                            lineHeight: 18,
                          }}
                        >
                          {lec.topicCovered || 'Regular Class'}
                        </Text>
                        <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 4 }}>
                          {dateLabel}
                          {lec.timeSlot ? `  ·  ${lec.timeSlot}` : ''}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.pill,
                          { backgroundColor: isPresent ? colors.safeSoft : colors.dangerSoft },
                        ]}
                      >
                        <Ionicons
                          name={isPresent ? 'checkmark-circle' : 'close-circle'}
                          size={12}
                          color={isPresent ? colors.safe : colors.danger}
                        />
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: isPresent ? colors.safe : colors.danger,
                          }}
                        >
                          {lec.attendance}
                        </Text>
                      </View>
                    </View>
                  </FadeSlideView>
                );
              })
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    borderWidth: 1,
    overflow: 'hidden',
  },
  headerRow: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetInput: {
    width: 48,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '700',
    paddingVertical: 0,
  },
  noteInput: {
    flex: 1,
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 13,
  },
  saveBtn: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  segmentedBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  lectureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
});
