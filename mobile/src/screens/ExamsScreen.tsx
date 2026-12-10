import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { FadeSlideView, ScalePressable, SkeletonBox } from '../components/MotionViews';
import { FindSeatPanel } from '../components/FindSeatPanel';
import { useResponsive } from '../hooks/useResponsive';
import {
  downloadHallTicket,
  getExamSchedule,
  getExamScore,
  getExamSessions,
  getHallTicketOptions,
} from '../services/api';
import { useTheme } from '../theme/ThemeContext';
import {
  ExamSchedule,
  ExamScoreResponse,
  ExamSession,
  HallTicketOption,
  UserDetails,
} from '../types';

interface ExamsScreenProps {
  studentId?: number;
  userDetails?: UserDetails | null;
  refreshing: boolean;
  onRefresh: () => void;
}

export function ExamsScreen({
  studentId,
  userDetails,
  refreshing,
  onRefresh,
}: ExamsScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, isMedium, isExpanded, gridCols, gutter, maxWidth } = useResponsive();

  const [subTab, setSubTab] = useState<'schedule' | 'results' | 'tickets' | 'seating'>('schedule');

  const [exams, setExams] = useState<ExamSchedule[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);

  const [scores, setScores] = useState<ExamScoreResponse | null>(null);
  const [loadingScores, setLoadingScores] = useState(false);
  const [expandedSem, setExpandedSem] = useState<string | null>(null);
  const [targetCgpa, setTargetCgpa] = useState('8.75');
  const [whatIfSgpa, setWhatIfSgpa] = useState(9.0);

  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [selectedSession, setSelectedSession] = useState<number | null>(null);
  const [tickets, setTickets] = useState<HallTicketOption[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const loadExams = async () => {
      setLoadingExams(true);
      const data = await getExamSchedule();
      if (active) {
        const sorted = [...data].sort((a, b) => {
          const da = a.strExamDate.split('/').reverse().join('-');
          const db = b.strExamDate.split('/').reverse().join('-');
          return new Date(da).getTime() - new Date(db).getTime();
        });
        setExams(sorted);
        setLoadingExams(false);
      }
    };
    loadExams();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (subTab === 'results' && !scores) {
      setLoadingScores(true);
      getExamScore().then((data) => {
        setScores(data);
        if (data?.studentSemesterWiseMarksDetailsList?.length) {
          const last =
            data.studentSemesterWiseMarksDetailsList[
              data.studentSemesterWiseMarksDetailsList.length - 1
            ];
          setExpandedSem(last.semesterName);
        }
        setLoadingScores(false);
      });
    }

    if (subTab === 'tickets' && sessions.length === 0 && studentId) {
      setLoadingTickets(true);
      getExamSessions(studentId).then(async (list) => {
        setSessions(list);
        if (list.length > 0) {
          setSelectedSession(list[0].sessionId);
          const opts = await getHallTicketOptions(list[0].sessionId);
          setTickets(opts);
        }
        setLoadingTickets(false);
      });
    }
  }, [subTab, scores, sessions.length, studentId]);

  const handleSessionChange = async (sessionId: number) => {
    setSelectedSession(sessionId);
    setLoadingTickets(true);
    const opts = await getHallTicketOptions(sessionId);
    setTickets(opts);
    setLoadingTickets(false);
  };

  const handleDownloadTicket = async (t: HallTicketOption) => {
    setDownloadingId(t.id);
    try {
      await downloadHallTicket(t.id, t.title);
    } catch (err: any) {
      Alert.alert('Download failed', err?.message || 'Unable to fetch Hall Ticket PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const daysUntil = (dmy: string) => {
    const [d, m, y] = dmy.split('/').map(Number);
    if (!d || !m || !y) return null;
    const target = new Date(y, m - 1, d);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  };

  const completedSems = scores?.studentSemesterWiseMarksDetailsList?.length || 0;
  const remainingSems = Math.max(0, 8 - completedSems);
  const currentCgpa = scores?.cgpa || 0;
  const targetVal = parseFloat(targetCgpa) || 0;
  const requiredSgpa =
    remainingSems > 0 ? (targetVal * 8 - currentCgpa * completedSems) / remainingSems : currentCgpa;

  const projectedCgpaWithWhatIf =
    completedSems < 8
      ? (currentCgpa * completedSems + whatIfSgpa) / (completedSems + 1)
      : currentCgpa;

  const railWidth = isExpanded ? 88 : 0;
  const availableWidth = Math.min(width - railWidth, maxWidth) - gutter * 2;
  const cardGap = 12;
  const cardWidth =
    gridCols === 1 ? availableWidth : (availableWidth - cardGap * (gridCols - 1)) / gridCols;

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
        {/* Header & Segmented Tabs */}
        <FadeSlideView>
          <View style={{ gap: 12 }}>
            <View>
              <Text style={{ fontSize: 22, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.5 }}>
                Exams, Results & Admit Cards
              </Text>
              <Text style={{ fontSize: 12.5, color: colors.textMuted, marginTop: 2 }}>
                Datesheet countdowns, SGPA, admit cards & seat finder
              </Text>
            </View>

            <View style={[styles.segmented, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {(
                [
                  { id: 'schedule', label: 'Datesheet' },
                  { id: 'results', label: 'Results' },
                  { id: 'tickets', label: 'Admit Card' },
                  { id: 'seating', label: 'Find Seat' },
                ] as const
              ).map((t) => {
                const active = subTab === t.id;
                return (
                  <ScalePressable
                    key={t.id}
                    onPress={() => setSubTab(t.id)}
                    style={[
                      styles.segBtn,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.elevated,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                      style={{
                        fontSize: 11.5,
                        fontWeight: '700',
                        color: active ? colors.textPrimary : colors.textMuted,
                      }}
                    >
                      {t.label}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          </View>
        </FadeSlideView>

        {/* SubTab 1: Datesheet */}
        {subTab === 'schedule' &&
          (loadingExams ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: cardGap }}>
              {[0, 1, 2].map((k) => (
                <View key={k} style={{ width: cardWidth }}>
                  <SkeletonBox height={138} borderRadius={18} />
                </View>
              ))}
            </View>
          ) : exams.length === 0 ? (
            <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border, alignItems: 'center', padding: 36, gap: 8 }]}>
              <Ionicons name="calendar-outline" size={30} color={colors.textMuted} />
              <Text style={{ fontSize: 16, fontWeight: '800', color: colors.textPrimary }}>
                No Exams Scheduled
              </Text>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: cardGap }}>
              {exams.map((ex, idx) => {
                const days = daysUntil(ex.strExamDate);
                return (
                  <FadeSlideView
                    key={`${ex.courseCode}-${idx}`}
                    delay={Math.min(idx, 7) * 35}
                    style={{ width: cardWidth }}
                  >
                    <View
                      style={[
                        styles.panel,
                        { backgroundColor: colors.surface, borderColor: colors.border, gap: 8 },
                      ]}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <View style={[styles.badge, { backgroundColor: colors.subtle }]}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                            {ex.courseCode}
                          </Text>
                        </View>
                        {days !== null && days >= 0 ? (
                          <View
                            style={[
                              styles.badge,
                              { backgroundColor: days <= 3 ? colors.dangerSoft : colors.warningSoft },
                            ]}
                          >
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: '700',
                                color: days <= 3 ? colors.danger : colors.warning,
                              }}
                            >
                              {days === 0 ? 'Today' : `T-${days}d`}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <Text style={{ fontSize: 15.5, fontWeight: '700', color: colors.textPrimary }}>
                        {ex.courseName}
                      </Text>
                      <Text style={{ fontSize: 12, color: colors.textMuted }}>
                        {ex.evalLevelComponentName || ex.courseComponentName} · {ex.examMode}
                      </Text>

                      <View style={{ paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border, gap: 4 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Feather name="calendar" size={12.5} color={colors.accent} />
                          <Text style={{ fontSize: 12.5, fontWeight: '600', color: colors.textSecondary }}>
                            {ex.strExamDate}
                            {ex.strExamTime ? ` · ${ex.strExamTime}` : ''}
                          </Text>
                        </View>
                        {ex.examVenueName ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Feather name="map-pin" size={12.5} color={colors.textMuted} />
                            <Text style={{ fontSize: 12.5, color: colors.textMuted }}>
                              {ex.examVenueName}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  </FadeSlideView>
                );
              })}
            </View>
          ))}

        {/* SubTab 2: Results & CGPA */}
        {subTab === 'results' &&
          (loadingScores ? (
            <View style={{ gap: 12 }}>
              <SkeletonBox height={210} borderRadius={18} />
              <SkeletonBox height={200} borderRadius={18} />
            </View>
          ) : !scores || !scores.studentSemesterWiseMarksDetailsList?.length ? (
            <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border, alignItems: 'center', padding: 38, gap: 8 }]}>
              <Ionicons name="ribbon-outline" size={30} color={colors.textMuted} />
              <Text style={{ fontSize: 16, fontWeight: '800', color: colors.textPrimary }}>
                No Results Published Yet
              </Text>
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              <View style={{ flexDirection: isMedium ? 'row' : 'column', gap: 14 }}>
                {/* Cumulative GPA + Bar Chart */}
                <FadeSlideView style={{ flex: isMedium ? 1.15 : undefined }}>
                  <View
                    style={[
                      styles.panel,
                      { backgroundColor: colors.surface, borderColor: colors.border, gap: 14 },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View>
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: colors.textMuted,
                            textTransform: 'uppercase',
                            letterSpacing: 0.7,
                          }}
                        >
                          Cumulative GPA
                        </Text>
                        <Text
                          style={{
                            fontSize: 34,
                            fontWeight: '800',
                            color: colors.accent,
                            fontVariant: ['tabular-nums'],
                            marginTop: 2,
                          }}
                        >
                          {scores.cgpa.toFixed(2)}
                        </Text>
                      </View>
                      <View style={[styles.badge, { backgroundColor: colors.subtle }]}>
                        <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.textSecondary }}>
                          {completedSems}/8 sems
                        </Text>
                      </View>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: 130, paddingTop: 12 }}>
                      {scores.studentSemesterWiseMarksDetailsList.map((sem) => {
                        const heightPct = Math.max(18, (sem.sgpa / 10) * 100);
                        return (
                          <View
                            key={sem.semesterName}
                            style={{ flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: 5 }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.textPrimary, fontVariant: ['tabular-nums'] }}>
                              {sem.sgpa.toFixed(2)}
                            </Text>
                            <View
                              style={{
                                width: '100%',
                                maxWidth: 42,
                                height: `${heightPct * 0.72}%`,
                                borderTopLeftRadius: 8,
                                borderTopRightRadius: 8,
                                borderBottomLeftRadius: 3,
                                borderBottomRightRadius: 3,
                                backgroundColor: colors.accentBg,
                              }}
                            />
                            <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textMuted }}>
                              {sem.semesterName.replace('Semester ', 'S')}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                </FadeSlideView>

                {/* Target & Simulator */}
                <FadeSlideView delay={40} style={{ flex: isMedium ? 1 : undefined }}>
                  <View
                    style={[
                      styles.panel,
                      { backgroundColor: colors.surface, borderColor: colors.border, gap: 14, flex: 1 },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                      <Feather name="target" size={15} color={colors.accent} />
                      <Text style={{ fontSize: 14.5, fontWeight: '700', color: colors.textPrimary }}>
                        CGPA Target & Simulator
                      </Text>
                    </View>

                    <View style={{ gap: 6 }}>
                      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textMuted }}>
                        Target Graduation CGPA
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <TextInput
                          value={targetCgpa}
                          onChangeText={setTargetCgpa}
                          keyboardType="decimal-pad"
                          style={[
                            styles.targetInput,
                            {
                              backgroundColor: colors.elevated,
                              borderColor: colors.borderStrong,
                              color: colors.textPrimary,
                            },
                          ]}
                        />
                        <Text style={{ flex: 1, fontSize: 12.5, fontWeight: '600', color: colors.textSecondary }}>
                          {remainingSems === 0
                            ? 'All 8 semesters completed.'
                            : requiredSgpa > 10
                              ? `Needs ${requiredSgpa.toFixed(2)} SGPA (>10.0)`
                              : requiredSgpa <= 0
                                ? 'Target already secured.'
                                : `Need ${requiredSgpa.toFixed(2)} avg SGPA across next ${remainingSems} sem(s).`}
                        </Text>
                      </View>
                    </View>

                    <View style={{ paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border, gap: 8 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.textSecondary }}>
                          Next Sem SGPA What-If
                        </Text>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.accent, fontVariant: ['tabular-nums'] }}>
                          {whatIfSgpa.toFixed(1)}
                        </Text>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <ScalePressable
                          onPress={() => setWhatIfSgpa((v) => Math.max(5, Number((v - 0.1).toFixed(1))))}
                          style={[styles.stepBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
                        >
                          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>-</Text>
                        </ScalePressable>
                        <View style={{ flex: 1, flexDirection: 'row', gap: 5 }}>
                          {[7.5, 8.0, 8.5, 9.0, 9.5].map((preset) => {
                            const active = Math.abs(whatIfSgpa - preset) < 0.05;
                            return (
                              <ScalePressable
                                key={preset}
                                onPress={() => setWhatIfSgpa(preset)}
                                style={[
                                  styles.presetPill,
                                  {
                                    flex: 1,
                                    backgroundColor: active ? colors.accentSoft : colors.elevated,
                                    borderColor: active ? colors.accent : colors.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={{
                                    fontSize: 11.5,
                                    fontWeight: '700',
                                    color: active ? colors.accent : colors.textSecondary,
                                  }}
                                >
                                  {preset.toFixed(1)}
                                </Text>
                              </ScalePressable>
                            );
                          })}
                        </View>
                        <ScalePressable
                          onPress={() => setWhatIfSgpa((v) => Math.min(10, Number((v + 0.1).toFixed(1))))}
                          style={[styles.stepBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
                        >
                          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>+</Text>
                        </ScalePressable>
                      </View>

                      <Text style={{ fontSize: 12.5, color: colors.textSecondary }}>
                        Projected CGPA:{' '}
                        <Text style={{ fontWeight: '800', color: colors.textPrimary }}>
                          {projectedCgpaWithWhatIf.toFixed(2)}
                        </Text>
                      </Text>
                    </View>
                  </View>
                </FadeSlideView>
              </View>

              {/* Expandable Semesters */}
              <View style={{ gap: 10 }}>
                {scores.studentSemesterWiseMarksDetailsList.map((sem) => {
                  const isOpen = expandedSem === sem.semesterName;
                  return (
                    <View
                      key={sem.semesterName}
                      style={[
                        styles.panel,
                        { backgroundColor: colors.surface, borderColor: colors.border, padding: 0, overflow: 'hidden' },
                      ]}
                    >
                      <ScalePressable
                        onPress={() => setExpandedSem(isOpen ? null : sem.semesterName)}
                        style={{
                          paddingHorizontal: 16,
                          paddingVertical: 14,
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <View>
                          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.textPrimary }}>
                            {sem.semesterName}
                          </Text>
                          <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                            {sem.studentMarksDetailsDTO.length} Subjects
                          </Text>
                        </View>

                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
                            <Text style={{ fontSize: 17, fontWeight: '800', color: colors.accent, fontVariant: ['tabular-nums'] }}>
                              {sem.sgpa.toFixed(2)}
                            </Text>
                            <Text style={{ fontSize: 11, color: colors.textMuted }}>SGPA</Text>
                          </View>
                          <Feather
                            name={isOpen ? 'chevron-up' : 'chevron-down'}
                            size={16}
                            color={colors.textMuted}
                          />
                        </View>
                      </ScalePressable>

                      {isOpen ? (
                        <View style={{ padding: 14, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border, gap: 6 }}>
                          {sem.studentMarksDetailsDTO.map((sub, idx) => {
                            const comp =
                              sub.courseCompDTOList.find((c) => c.courseCompName === 'THEORY') ||
                              sub.courseCompDTOList[0];
                            const grade = comp?.compSessionLevelMarks?.[0]?.grade || '-';
                            const result = comp?.compSessionLevelMarks?.[0]?.result || 'PASS';
                            const isFail = result === 'FAIL' || grade === 'F';

                            return (
                              <View
                                key={`${sub.courseCode}-${idx}`}
                                style={{
                                  flexDirection: 'row',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  paddingHorizontal: 12,
                                  paddingVertical: 9,
                                  borderRadius: 10,
                                  backgroundColor: colors.elevated,
                                  gap: 8,
                                }}
                              >
                                <View style={{ flex: 1 }}>
                                  <Text style={{ fontSize: 13.5, fontWeight: '600', color: colors.textPrimary }}>
                                    {sub.courseName}
                                  </Text>
                                  <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 1 }}>
                                    {sub.courseCode}
                                  </Text>
                                </View>
                                <View
                                  style={[
                                    styles.badge,
                                    { backgroundColor: isFail ? colors.dangerSoft : colors.safeSoft },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      fontSize: 12,
                                      fontWeight: '800',
                                      color: isFail ? colors.danger : colors.safe,
                                    }}
                                  >
                                    {grade}
                                  </Text>
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          ))}

        {/* SubTab 3: Hall Tickets */}
        {subTab === 'tickets' && (
          <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border, gap: 14 }]}>
            <View>
              <Text style={{ fontSize: 16, fontWeight: '800', color: colors.textPrimary }}>
                Hall Tickets
              </Text>
              <Text style={{ fontSize: 12.5, color: colors.textMuted, marginTop: 2 }}>
                Download & share official session admit cards as PDF
              </Text>
            </View>

            {sessions.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {sessions.map((s) => {
                  const active = s.sessionId === selectedSession;
                  return (
                    <ScalePressable
                      key={s.sessionId}
                      onPress={() => handleSessionChange(s.sessionId)}
                      style={[
                        styles.sessionChip,
                        {
                          backgroundColor: active ? colors.accentSoft : colors.elevated,
                          borderColor: active ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: '700',
                          color: active ? colors.accent : colors.textSecondary,
                        }}
                      >
                        {s.sessionName}
                      </Text>
                    </ScalePressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {loadingTickets ? (
              <View style={{ gap: 8 }}>
                <SkeletonBox height={56} borderRadius={12} />
                <SkeletonBox height={56} borderRadius={12} />
              </View>
            ) : tickets.length === 0 ? (
              <Text style={{ textAlign: 'center', paddingVertical: 24, color: colors.textMuted }}>
                No hall tickets available for this session.
              </Text>
            ) : (
              <View style={{ gap: 8 }}>
                {tickets.map((t) => (
                  <View
                    key={t.id}
                    style={[
                      styles.ticketRow,
                      { backgroundColor: colors.elevated, borderColor: colors.border },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                      <Feather name="file-text" size={18} color={colors.accent} />
                      <Text style={{ fontSize: 13.5, fontWeight: '600', color: colors.textPrimary, flex: 1 }}>
                        {t.title}
                      </Text>
                    </View>
                    <ScalePressable
                      onPress={() => handleDownloadTicket(t)}
                      disabled={downloadingId === t.id}
                      style={[styles.dlBtn, { backgroundColor: colors.accentBg }]}
                    >
                      {downloadingId === t.id ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <Feather name="download" size={13} color="#FFFFFF" />
                          <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#FFFFFF' }}>
                            PDF
                          </Text>
                        </>
                      )}
                    </ScalePressable>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* SubTab 4: Find My Seat */}
        {subTab === 'seating' && (
          <FindSeatPanel userDetails={userDetails} availableWidth={availableWidth} />
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 5,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  targetInput: {
    width: 82,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetPill: {
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  ticketRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  dlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
});
