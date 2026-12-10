import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { getFindSeatExams, searchFindSeat } from '../services/api';
import { useTheme } from '../theme/ThemeContext';
import {
  FindSeatBlock,
  FindSeatExam,
  FindSeatResult,
  UserDetails,
} from '../types';
import { FadeSlideView, ScalePressable } from './MotionViews';

interface FindSeatPanelProps {
  userDetails?: UserDetails | null;
  availableWidth: number;
}

const MAX_SEAT_BOXES = 400;

export function FindSeatPanel({ userDetails, availableWidth }: FindSeatPanelProps) {
  const { colors } = useTheme();

  const defaultId =
    userDetails?.registrationNumber?.trim() || userDetails?.rollNumber?.trim() || '';

  const [exams, setExams] = useState<FindSeatExam[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [loadingExams, setLoadingExams] = useState(true);
  const [serverOffline, setServerOffline] = useState(false);

  const [rollNumber, setRollNumber] = useState(defaultId);
  const [course, setCourse] = useState(userDetails?.degreeName || '');
  const [department, setDepartment] = useState('');
  const [yearSemester, setYearSemester] = useState('');
  const [showOptional, setShowOptional] = useState(false);

  const [searching, setSearching] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'error' | 'warning' | 'info'; text: string } | null>(
    null
  );
  const [result, setResult] = useState<FindSeatResult | null>(null);

  useEffect(() => {
    if (!rollNumber && defaultId) {
      setRollNumber(defaultId);
    }
  }, [defaultId, rollNumber]);

  const loadExamList = useCallback(async () => {
    setLoadingExams(true);
    setServerOffline(false);
    const res = await getFindSeatExams();
    setExams(res.exams);
    setServerOffline(!!res.offline);
    if (res.exams.length === 1) {
      setSelectedExamId(res.exams[0].id);
    } else if (res.exams.length > 1) {
      setSelectedExamId((prev) =>
        prev && res.exams.some((e) => e.id === prev) ? prev : null
      );
    } else {
      setSelectedExamId(null);
    }
    setLoadingExams(false);
  }, []);

  useEffect(() => {
    loadExamList();
  }, [loadExamList]);

  const handleSearch = async () => {
    const trimmed = rollNumber.trim();
    if (!trimmed) {
      setNotice({ kind: 'error', text: 'Please enter your Roll Number or Reg No.' });
      return;
    }
    if (exams.length > 1 && !selectedExamId) {
      setNotice({ kind: 'info', text: 'Please select your examination shift above.' });
      return;
    }

    setSearching(true);
    setNotice(null);

    const res = await searchFindSeat({
      roll_number: trimmed,
      course,
      department,
      year_semester: yearSemester,
      exam_id: selectedExamId,
    });

    setSearching(false);

    if (res.status === 'ok' && res.result) {
      setResult(res.result);
      return;
    }

    setResult(null);

    switch (res.status) {
      case 'need_exam':
        if (res.exams?.length) {
          setExams(res.exams);
        } else {
          loadExamList();
        }
        setNotice({
          kind: 'info',
          text: res.message || 'Multiple examinations found. Select yours above.',
        });
        break;
      case 'need_more':
        setShowOptional(true);
        setNotice({
          kind: 'info',
          text:
            res.message ||
            'Multiple matches found. Fill Course, Branch or Semester below and search again.',
        });
        break;
      case 'not_found':
        setNotice({
          kind: 'warning',
          text:
            res.message ||
            'No seat found for this roll number. It may be an activity-based exam or you have no exam in this shift.',
        });
        break;
      case 'no_active_plan':
        setNotice({
          kind: 'warning',
          text: res.message || 'Seating plans have not been published yet.',
        });
        break;
      case 'rate_limited':
        setNotice({
          kind: 'warning',
          text: res.message || 'Too many requests. Please wait a moment and try again.',
        });
        break;
      default:
        setNotice({
          kind: 'error',
          text: res.message || 'Could not look up your seat right now.',
        });
    }
  };

  const renderRoomMap = (r: FindSeatResult) => {
    const pos = r.seat_position;
    const own = r.seat_grid;
    if (!pos || !own || !own.rows || !own.cols) return null;

    const myBlock = pos.block || 1;
    let blocks: FindSeatBlock[] =
      r.seat_blocks && r.seat_blocks.length > 0
        ? r.seat_blocks
        : [{ block: myBlock, rows: own.rows, cols: own.cols }];

    let totalBoxes = blocks.reduce((sum, b) => sum + b.rows * b.cols, 0);
    if (totalBoxes > MAX_SEAT_BOXES) {
      blocks = blocks.filter((b) => b.block === myBlock);
      totalBoxes = blocks.reduce((sum, b) => sum + b.rows * b.cols, 0);
    }
    if (!blocks.length || totalBoxes > MAX_SEAT_BOXES) return null;

    return (
      <View
        style={[
          styles.panel,
          { backgroundColor: colors.surface, borderColor: colors.border, gap: 12 },
        ]}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Ionicons name="grid-outline" size={16} color={colors.accent} />
            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.textPrimary }}>
              Room Layout
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={[styles.swatch, { backgroundColor: colors.accentBg }]} />
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.textSecondary }}>
              Your seat (R{pos.row} C{pos.col})
            </Text>
          </View>
        </View>

        {/* Front of room banner */}
        <View style={[styles.screenBar, { backgroundColor: colors.elevated, borderColor: colors.borderStrong }]}>
          <Text style={{ fontSize: 10.5, fontWeight: '800', letterSpacing: 1, color: colors.textMuted }}>
            FRONT OF ROOM / INVIGILATOR DESK
          </Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator
          contentContainerStyle={{ gap: 18, paddingVertical: 4 }}
        >
          {blocks.map((blk) => {
            const isMine = blk.block === myBlock;
            const colGaps = blk.col_gaps || [];
            const rowGaps = blk.row_gaps || [];

            return (
              <View key={`blk-${blk.block}`} style={{ gap: 6 }}>
                {blocks.length > 1 ? (
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: '700',
                      color: isMine ? colors.accent : colors.textMuted,
                    }}
                  >
                    Block {blk.block}
                    {isMine ? ' (Your Block)' : ''}
                  </Text>
                ) : null}

                <View style={{ gap: 5 }}>
                  {Array.from({ length: blk.rows }, (_, rIdx) => {
                    const rowNum = rIdx + 1;
                    const hasRowGap = rowNum < blk.rows && rowGaps.includes(rowNum);
                    return (
                      <View key={`r-${rowNum}`}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <Text
                            style={{
                              width: 18,
                              fontSize: 10.5,
                              fontWeight: '700',
                              color: colors.textMuted,
                              textAlign: 'center',
                              fontVariant: ['tabular-nums'],
                            }}
                          >
                            {rowNum}
                          </Text>

                          {Array.from({ length: blk.cols }, (_, cIdx) => {
                            const colNum = cIdx + 1;
                            const isMe = isMine && rowNum === pos.row && colNum === pos.col;
                            const hasColGap = colNum < blk.cols && colGaps.includes(colNum);

                            return (
                              <React.Fragment key={`c-${colNum}`}>
                                <View
                                  style={[
                                    styles.seatBox,
                                    {
                                      backgroundColor: isMe ? colors.accentBg : colors.elevated,
                                      borderColor: isMe ? colors.textPrimary : colors.border,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      fontSize: 9.5,
                                      fontWeight: isMe ? '800' : '600',
                                      color: isMe ? '#FFFFFF' : colors.textMuted,
                                      fontVariant: ['tabular-nums'],
                                    }}
                                  >
                                    R{rowNum}
                                  </Text>
                                  <Text
                                    style={{
                                      fontSize: 9.5,
                                      fontWeight: isMe ? '800' : '600',
                                      color: isMe ? '#FFFFFF' : colors.textSecondary,
                                      fontVariant: ['tabular-nums'],
                                    }}
                                  >
                                    C{colNum}
                                  </Text>
                                </View>
                                {hasColGap ? <View style={{ width: 12 }} /> : null}
                              </React.Fragment>
                            );
                          })}
                        </View>
                        {hasRowGap ? <View style={{ height: 9 }} /> : null}
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </View>
    );
  };

  const stepCardWidth = (availableWidth - 32 - 10) / 2;

  const regNo = userDetails?.registrationNumber?.trim();
  const univRoll = userDetails?.rollNumber?.trim();
  const showQuickToggle = !!(regNo || univRoll);

  return (
    <View style={{ gap: 14 }}>
      {/* Lookup Card */}
      <FadeSlideView delay={30}>
        <View
          style={[
            styles.panel,
            { backgroundColor: colors.surface, borderColor: colors.border, gap: 12 },
          ]}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Ionicons name="location-outline" size={16} color={colors.accent} />
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.textPrimary }}>
                Find Exam Room & Seat
              </Text>
            </View>
            <ScalePressable
              onPress={loadExamList}
              style={[styles.refreshBtn, { backgroundColor: colors.elevated, borderColor: colors.border }]}
            >
              <Feather name="refresh-cw" size={13} color={colors.textSecondary} />
            </ScalePressable>
          </View>

          {/* Exam Status / Picker */}
          {loadingExams ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text style={{ fontSize: 12.5, color: colors.textMuted }}>
                Checking published seating plans…
              </Text>
            </View>
          ) : serverOffline ? (
            <View
              style={[
                styles.alertBox,
                { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
              ]}
            >
              <Feather name="wifi-off" size={14} color={colors.danger} />
              <Text style={{ flex: 1, fontSize: 12.5, fontWeight: '600', color: colors.danger }}>
                FindMySeat server unreachable right now. Pull to refresh or tap retry.
              </Text>
            </View>
          ) : exams.length === 0 ? (
            <View
              style={[
                styles.alertBox,
                { backgroundColor: colors.warningSoft, borderColor: colors.warning },
              ]}
            >
              <Feather name="clock" size={14} color={colors.warning} />
              <Text style={{ flex: 1, fontSize: 12.5, fontWeight: '600', color: colors.warning }}>
                No active seating plan published yet. Check back closer to exam time.
              </Text>
            </View>
          ) : exams.length === 1 ? (
            <View
              style={[
                styles.examPill,
                { backgroundColor: colors.elevated, borderColor: colors.borderStrong },
              ]}
            >
              <Feather name="file-text" size={13} color={colors.accent} />
              <Text
                numberOfLines={2}
                style={{ flex: 1, fontSize: 12, fontWeight: '600', color: colors.textSecondary, lineHeight: 17 }}
              >
                {exams[0].name}
              </Text>
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted }}>
                SELECT EXAMINATION
              </Text>
              {exams.map((ex) => {
                const active = selectedExamId === ex.id;
                return (
                  <ScalePressable
                    key={ex.id}
                    onPress={() => setSelectedExamId(ex.id)}
                    style={[
                      styles.examOption,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.elevated,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={15}
                      color={active ? colors.accent : colors.textMuted}
                    />
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 12.5,
                        fontWeight: active ? '700' : '600',
                        color: active ? colors.textPrimary : colors.textSecondary,
                      }}
                    >
                      {ex.name}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          )}

          {/* Roll Number Input */}
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.textSecondary }}>
              Roll Number / Reg No
            </Text>
            <View
              style={[
                styles.inputWrap,
                { backgroundColor: colors.elevated, borderColor: colors.borderStrong },
              ]}
            >
              <Feather name="hash" size={15} color={colors.textMuted} />
              <TextInput
                value={rollNumber}
                onChangeText={(txt) => {
                  setRollNumber(txt);
                  if (notice) setNotice(null);
                }}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="e.g. 202401100xxxxx"
                placeholderTextColor={colors.textMuted}
                returnKeyType="search"
                onSubmitEditing={handleSearch}
                style={[styles.input, { color: colors.textPrimary }]}
              />
              {rollNumber ? (
                <ScalePressable onPress={() => setRollNumber('')} hitSlop={8}>
                  <Feather name="x-circle" size={15} color={colors.textMuted} />
                </ScalePressable>
              ) : null}
            </View>

            {showQuickToggle ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                {regNo ? (
                  <ScalePressable
                    onPress={() => setRollNumber(regNo)}
                    style={[
                      styles.chipBtn,
                      {
                        backgroundColor: rollNumber === regNo ? colors.accentSoft : colors.elevated,
                        borderColor: rollNumber === regNo ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                      My Reg No ({regNo})
                    </Text>
                  </ScalePressable>
                ) : null}
                {univRoll && univRoll !== regNo ? (
                  <ScalePressable
                    onPress={() => setRollNumber(univRoll)}
                    style={[
                      styles.chipBtn,
                      {
                        backgroundColor: rollNumber === univRoll ? colors.accentSoft : colors.elevated,
                        borderColor: rollNumber === univRoll ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                      Univ Roll ({univRoll})
                    </Text>
                  </ScalePressable>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Optional extra filters */}
          <ScalePressable
            onPress={() => setShowOptional((v) => !v)}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 }}
          >
            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted }}>
              Course, branch or semester (optional)
            </Text>
            <Feather
              name={showOptional ? 'chevron-up' : 'chevron-down'}
              size={15}
              color={colors.textMuted}
            />
          </ScalePressable>

          {showOptional ? (
            <View style={{ gap: 8 }}>
              <TextInput
                value={course}
                onChangeText={setCourse}
                placeholder="Course (e.g. B.Tech)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.smallInput,
                  { backgroundColor: colors.elevated, borderColor: colors.border, color: colors.textPrimary },
                ]}
              />
              <TextInput
                value={department}
                onChangeText={setDepartment}
                placeholder="Branch (e.g. Computer Science & Engineering)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.smallInput,
                  { backgroundColor: colors.elevated, borderColor: colors.border, color: colors.textPrimary },
                ]}
              />
              <TextInput
                value={yearSemester}
                onChangeText={setYearSemester}
                placeholder="Year / Semester (e.g. 2nd Year / 4th Semester)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.smallInput,
                  { backgroundColor: colors.elevated, borderColor: colors.border, color: colors.textPrimary },
                ]}
              />
            </View>
          ) : null}

          {notice ? (
            <View
              style={[
                styles.alertBox,
                {
                  backgroundColor:
                    notice.kind === 'error'
                      ? colors.dangerSoft
                      : notice.kind === 'warning'
                        ? colors.warningSoft
                        : colors.accentSoft,
                  borderColor:
                    notice.kind === 'error'
                      ? colors.danger
                      : notice.kind === 'warning'
                        ? colors.warning
                        : colors.accent,
                },
              ]}
            >
              <Ionicons
                name={
                  notice.kind === 'error'
                    ? 'alert-circle'
                    : notice.kind === 'warning'
                      ? 'warning'
                      : 'information-circle'
                }
                size={16}
                color={
                  notice.kind === 'error'
                    ? colors.danger
                    : notice.kind === 'warning'
                      ? colors.warning
                      : colors.accent
                }
              />
              <Text style={{ flex: 1, fontSize: 12.5, fontWeight: '600', color: colors.textPrimary, lineHeight: 18 }}>
                {notice.text}
              </Text>
            </View>
          ) : null}

          <ScalePressable
            disabled={searching}
            onPress={handleSearch}
            style={[
              styles.searchBtn,
              { backgroundColor: colors.accentBg, opacity: searching ? 0.72 : 1 },
            ]}
          >
            {searching ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Feather name="search" size={15} color="#FFFFFF" />
                <Text style={{ fontSize: 14.5, fontWeight: '800', color: '#FFFFFF' }}>
                  Find My Seat
                </Text>
              </>
            )}
          </ScalePressable>
        </View>
      </FadeSlideView>

      {/* Seat Result */}
      {result ? (
        <FadeSlideView delay={50}>
          <View style={{ gap: 12 }}>
            <View
              style={[
                styles.panel,
                { backgroundColor: colors.surface, borderColor: colors.accent, gap: 12 },
              ]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.textPrimary }}>
                  Your Exam Seat
                </Text>
                <View style={[styles.badge, { backgroundColor: colors.safeSoft }]}>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: colors.safe }}>
                    CONFIRMED
                  </Text>
                </View>
              </View>

              {/* 4-Step Route Grid */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <View
                  style={[
                    styles.routeStep,
                    { width: stepCardWidth, backgroundColor: colors.elevated, borderColor: colors.border },
                  ]}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: colors.textMuted }}>
                    BUILDING
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={{ fontSize: 16, fontWeight: '800', color: colors.textPrimary }}
                  >
                    {result.building || '—'}
                  </Text>
                </View>

                <View
                  style={[
                    styles.routeStep,
                    { width: stepCardWidth, backgroundColor: colors.elevated, borderColor: colors.border },
                  ]}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: colors.textMuted }}>
                    FLOOR
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={{ fontSize: 16, fontWeight: '800', color: colors.textPrimary }}
                  >
                    {result.floor || '—'}
                  </Text>
                </View>

                <View
                  style={[
                    styles.routeStep,
                    { width: stepCardWidth, backgroundColor: colors.elevated, borderColor: colors.border },
                  ]}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: colors.textMuted }}>
                    ROOM
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={{ fontSize: 16, fontWeight: '800', color: colors.textPrimary }}
                  >
                    {result.room || '—'}
                  </Text>
                </View>

                <View
                  style={[
                    styles.routeStep,
                    { width: stepCardWidth, backgroundColor: colors.accentSoft, borderColor: colors.accent },
                  ]}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: '800', color: colors.accent }}>
                    SEAT NUMBER
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={{ fontSize: 17, fontWeight: '800', color: colors.textPrimary }}
                  >
                    {result.seat || 'Not assigned'}
                  </Text>
                </View>
              </View>

              {/* Facts */}
              <View style={[styles.factsBox, { borderTopColor: colors.border }]}>
                {[
                  { label: 'Exam', value: result.exam_name },
                  { label: 'Roll No', value: result.roll_number },
                  { label: 'Date', value: result.exam_date },
                  { label: 'Time', value: result.exam_time },
                  { label: 'Course', value: result.course },
                  { label: 'Branch', value: result.department },
                  { label: 'Year / Sem', value: result.year_semester },
                ]
                  .filter((f) => !!f.value)
                  .map((f) => (
                    <View key={f.label} style={styles.factRow}>
                      <Text style={{ fontSize: 12, color: colors.textMuted, width: 82 }}>
                        {f.label}
                      </Text>
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 12.5,
                          fontWeight: '600',
                          color: colors.textPrimary,
                        }}
                      >
                        {f.value}
                      </Text>
                    </View>
                  ))}
              </View>
            </View>

            {renderRoomMap(result)}
          </View>
        </FadeSlideView>
      ) : null}

      <Text style={{ fontSize: 11, color: colors.textMuted, textAlign: 'center', marginTop: 2 }}>
        Seating lookup powered by FindMySeat (Vishal Nimoliya)
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  refreshBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  examPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
  },
  examOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '700',
    paddingVertical: 0,
  },
  smallInput: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 13,
  },
  chipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
  },
  searchBtn: {
    height: 46,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  routeStep: {
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3,
  },
  factsBox: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 6,
  },
  factRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  screenBar: {
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 5,
    alignItems: 'center',
  },
  swatch: {
    width: 11,
    height: 11,
    borderRadius: 3,
  },
  seatBox: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
