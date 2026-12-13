import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Grid,
  Hash,
  MapPin,
  RefreshCw,
  Search,
} from 'lucide-react';
import { getFindSeatDates, searchFindSeat } from '../services/api';
import { FindSeatBlock, FindSeatResult, UserDetails } from '../types';

interface FindSeatPanelProps {
  userDetails?: UserDetails | null;
}

const MAX_SEAT_BOXES = 400;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatShortChip(iso: string): { top: string; sub: string } {
  const d = parseIsoDate(iso);
  if (!d) return { top: iso, sub: '' };
  return {
    top: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    sub: d.toLocaleDateString('en-US', { weekday: 'short' }),
  };
}

function formatPrettyDate(iso: string): string {
  const d = parseIsoDate(iso);
  if (!d) return iso;
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function FindSeatPanel({ userDetails }: FindSeatPanelProps) {
  const defaultId =
    userDetails?.registrationNumber?.trim() || userDetails?.rollNumber?.trim() || '';

  const todayIso = useMemo(() => toIsoDate(new Date()), []);

  const [examDates, setExamDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [loadingDates, setLoadingDates] = useState(true);
  const [serverOffline, setServerOffline] = useState(false);

  const [showCalendar, setShowCalendar] = useState(false);
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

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

  const runSearch = useCallback(
    async (dateOverride?: string, rollOverride?: string) => {
      const targetRoll = (rollOverride ?? rollNumber).trim();
      const targetDate = (dateOverride ?? selectedDate).trim();

      if (!targetRoll || targetRoll.length < 3) {
        setNotice({ kind: 'error', text: 'Please enter a valid Roll Number or Reg No.' });
        return;
      }
      if (!targetDate) {
        setNotice({ kind: 'info', text: 'Select your exam date to find your seat.' });
        return;
      }

      setSearching(true);
      setNotice(null);

      const res = await searchFindSeat({
        roll_number: targetRoll,
        exam_date: targetDate,
        course,
        department,
        year_semester: yearSemester,
      });

      setSearching(false);

      if (res.status === 'ok' && res.result) {
        setResult(res.result);
        return;
      }

      setResult(null);

      switch (res.status) {
        case 'no_exam':
          setNotice({
            kind: 'warning',
            text:
              res.message ||
              `No exam scheduled on ${formatPrettyDate(targetDate)}. Choose another date.`,
          });
          break;
        case 'need_more':
          setShowOptional(true);
          setNotice({
            kind: 'info',
            text:
              res.message ||
              'Multiple matches found. Fill Course, Branch or Semester below and try again.',
          });
          break;
        case 'not_found':
          setNotice({
            kind: 'warning',
            text:
              res.message ||
              'No seat found for this roll number on this date (activity-based exam or no exam today).',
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
    },
    [course, department, rollNumber, selectedDate, yearSemester]
  );

  const loadDates = useCallback(async () => {
    setLoadingDates(true);
    setServerOffline(false);
    const res = await getFindSeatDates();
    const sorted = [...res.dates].sort();
    setExamDates(sorted);
    setServerOffline(!!res.offline);

    if (sorted.length > 0) {
      const nextUpcoming = sorted.find((d) => d >= todayIso) || sorted[0];
      setSelectedDate((prev) => (prev && sorted.includes(prev) ? prev : nextUpcoming));
      const parsed = parseIsoDate(nextUpcoming);
      if (parsed) {
        setViewMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
      }
    } else {
      setSelectedDate((prev) => prev || todayIso);
    }
    setLoadingDates(false);
  }, [todayIso]);

  useEffect(() => {
    loadDates();
  }, [loadDates]);

  const handleSelectDate = (iso: string) => {
    setSelectedDate(iso);
    if (rollNumber.trim().length >= 3) {
      runSearch(iso, rollNumber);
    }
  };

  const handleSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    runSearch();
  };

  const calendarWeeks = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekdayMon = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: (string | null)[] = [];
    for (let i = 0; i < firstWeekdayMon; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(toIsoDate(new Date(year, month, day)));
    }
    while (cells.length % 7 !== 0) cells.push(null);

    const rows: (string | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [viewMonth]);

  const examDateSet = useMemo(() => new Set(examDates), [examDates]);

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
      <div className="panel" style={{ display: 'grid', gap: 12 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '0.94rem' }}>
            <Grid size={16} style={{ color: 'var(--accent)' }} />
            Room Layout
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', fontWeight: 600 }}>
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: 3,
                background: 'var(--accent-solid)',
                display: 'inline-block',
              }}
            />
            Your seat (R{pos.row} C{pos.col})
          </div>
        </div>

        <div
          style={{
            borderRadius: 8,
            border: '1px solid var(--border-strong)',
            background: 'var(--bg-elevated)',
            padding: '5px 10px',
            textAlign: 'center',
            fontSize: '0.7rem',
            fontWeight: 700,
            letterSpacing: '0.08em',
            color: 'var(--text-muted)',
          }}
        >
          FRONT OF ROOM / INVIGILATOR DESK
        </div>

        <div style={{ overflowX: 'auto', paddingBottom: 4 }}>
          <div style={{ display: 'inline-flex', gap: 22 }}>
            {blocks.map((blk) => {
              const isMine = blk.block === myBlock;
              const colGaps = blk.col_gaps || [];
              const rowGaps = blk.row_gaps || [];
              const colOffset = (blk.col_start || 1) - 1;

              return (
                <div key={`blk-${blk.block}`} style={{ display: 'grid', gap: 6 }}>
                  {blocks.length > 1 && (
                    <div
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        color: isMine ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                    >
                      Block {blk.block} {isMine ? '(Your Block)' : ''}
                    </div>
                  )}

                  <div style={{ display: 'grid', gap: 5 }}>
                    {Array.from({ length: blk.rows }, (_, rIdx) => {
                      const rowNum = rIdx + 1;
                      const hasRowGap = rowNum < blk.rows && rowGaps.includes(rowNum);
                      return (
                        <div key={`r-${rowNum}`}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            <span
                              className="mono"
                              style={{
                                width: 18,
                                textAlign: 'center',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                color: 'var(--text-muted)',
                              }}
                            >
                              {rowNum}
                            </span>

                            {Array.from({ length: blk.cols }, (_, cIdx) => {
                              const localCol = cIdx + 1;
                              const realCol = localCol + colOffset;
                              const isMe = isMine && rowNum === pos.row && realCol === pos.col;
                              const hasColGap = localCol < blk.cols && colGaps.includes(localCol);

                              return (
                                <div key={`c-${realCol}`} style={{ display: 'inline-flex', alignItems: 'center' }}>
                                  <div
                                    title={isMe ? 'Your Seat' : `Row ${rowNum} Col ${realCol}`}
                                    className="mono"
                                    style={{
                                      width: 36,
                                      height: 36,
                                      borderRadius: 8,
                                      border: `1px solid ${isMe ? 'var(--text-primary)' : 'var(--border)'}`,
                                      background: isMe ? 'var(--accent-solid)' : 'var(--bg-elevated)',
                                      color: isMe ? '#fff' : 'var(--text-secondary)',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      fontSize: '0.64rem',
                                      fontWeight: isMe ? 800 : 600,
                                      lineHeight: 1.15,
                                    }}
                                  >
                                    <span>R{rowNum}</span>
                                    <span>C{realCol}</span>
                                  </div>
                                  {hasColGap && <div style={{ width: 12 }} />}
                                </div>
                              );
                            })}
                          </div>
                          {hasRowGap && <div style={{ height: 9 }} />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const regNo = userDetails?.registrationNumber?.trim();
  const univRoll = userDetails?.rollNumber?.trim();

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <form onSubmit={handleSubmit} className="panel" style={{ display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.96rem' }}>
            <MapPin size={16} style={{ color: 'var(--accent)' }} />
            Find Exam Room & Seat
          </div>
          <button
            type="button"
            onClick={loadDates}
            className="btn btn-ghost btn-sm"
            title="Refresh published exam dates"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        <div style={{ display: 'grid', gap: 6 }}>
          <label htmlFor="seating-roll" style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
            1. Roll Number / Reg No
          </label>
          <div style={{ position: 'relative' }}>
            <Hash
              size={15}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              id="seating-roll"
              className="input mono"
              value={rollNumber}
              onChange={(e) => {
                setRollNumber(e.target.value);
                if (notice) setNotice(null);
              }}
              placeholder="e.g. 202401100xxxxx"
              style={{ paddingLeft: 34, fontWeight: 600 }}
            />
          </div>

          {(regNo || univRoll) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
              {regNo && (
                <button
                  type="button"
                  onClick={() => {
                    setRollNumber(regNo);
                    if (selectedDate) runSearch(selectedDate, regNo);
                  }}
                  className="btn btn-ghost btn-sm"
                  style={{
                    borderColor: rollNumber === regNo ? 'var(--accent)' : undefined,
                    background: rollNumber === regNo ? 'var(--accent-soft)' : undefined,
                  }}
                >
                  My Reg No ({regNo})
                </button>
              )}
              {univRoll && univRoll !== regNo && (
                <button
                  type="button"
                  onClick={() => {
                    setRollNumber(univRoll);
                    if (selectedDate) runSearch(selectedDate, univRoll);
                  }}
                  className="btn btn-ghost btn-sm"
                  style={{
                    borderColor: rollNumber === univRoll ? 'var(--accent)' : undefined,
                    background: rollNumber === univRoll ? 'var(--accent-soft)' : undefined,
                  }}
                >
                  Univ Roll ({univRoll})
                </button>
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              2. Exam Date {selectedDate ? `· ${formatPrettyDate(selectedDate)}` : ''}
            </span>
            <button
              type="button"
              onClick={() => setShowCalendar((v) => !v)}
              className="btn btn-ghost btn-sm"
              style={{
                borderColor: showCalendar ? 'var(--accent)' : undefined,
                background: showCalendar ? 'var(--accent-soft)' : undefined,
              }}
            >
              <Calendar size={13} />
              {showCalendar ? 'Hide Calendar' : 'Calendar'}
            </button>
          </div>

          {loadingDates ? (
            <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Loading published exam dates...
            </div>
          ) : serverOffline ? (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--danger)',
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: '0.84rem',
                fontWeight: 600,
              }}
            >
              FindMySeat server unreachable right now. Click Refresh to retry.
            </div>
          ) : examDates.length === 0 ? (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--warning)',
                background: 'var(--warning-soft)',
                color: 'var(--warning)',
                fontSize: '0.84rem',
                fontWeight: 600,
              }}
            >
              No exam dates published yet. You can still pick a date on the calendar.
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {examDates.map((iso) => {
                const active = selectedDate === iso;
                const { top, sub } = formatShortChip(iso);
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => handleSelectDate(iso)}
                    className="btn"
                    style={{
                      display: 'grid',
                      gap: 1,
                      padding: '7px 12px',
                      borderRadius: 10,
                      border: `1px solid ${active ? 'var(--accent)' : 'var(--border-strong)'}`,
                      background: active
                        ? 'linear-gradient(180deg, var(--accent-solid), var(--accent-hover))'
                        : 'var(--bg-elevated)',
                      color: active ? '#fff' : 'var(--text-primary)',
                      cursor: 'pointer',
                      textAlign: 'center',
                    }}
                  >
                    <span className="mono" style={{ fontSize: '0.82rem', fontWeight: 700 }}>{top}</span>
                    {sub && <span style={{ fontSize: '0.68rem', opacity: 0.85 }}>{sub}</span>}
                  </button>
                );
              })}
            </div>
          )}

          {showCalendar && (
            <div
              style={{
                padding: 12,
                borderRadius: 12,
                border: '1px solid var(--border-strong)',
                background: 'var(--bg-elevated)',
                display: 'grid',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <button
                  type="button"
                  onClick={() => setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
                  className="btn btn-ghost btn-sm"
                >
                  <ChevronLeft size={15} />
                </button>
                <strong style={{ fontSize: '0.88rem' }}>
                  {viewMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                </strong>
                <button
                  type="button"
                  onClick={() => setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
                  className="btn btn-ghost btn-sm"
                >
                  <ChevronRight size={15} />
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
                {WEEKDAYS.map((w) => (
                  <div
                    key={w}
                    style={{ textAlign: 'center', fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)' }}
                  >
                    {w}
                  </div>
                ))}
              </div>

              {calendarWeeks.map((week, rIdx) => (
                <div key={`wk-${rIdx}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
                  {week.map((iso, cIdx) => {
                    if (!iso) return <div key={`blank-${rIdx}-${cIdx}`} style={{ height: 34 }} />;
                    const isExamDay = examDateSet.has(iso);
                    const isSelected = selectedDate === iso;
                    const isToday = iso === todayIso;
                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => handleSelectDate(iso)}
                        className="mono"
                        style={{
                          height: 34,
                          borderRadius: 8,
                          border: `1px solid ${
                            isSelected || isExamDay
                              ? 'var(--accent)'
                              : isToday
                                ? 'var(--border-strong)'
                                : 'var(--border)'
                          }`,
                          background: isSelected
                            ? 'var(--accent-solid)'
                            : isExamDay
                              ? 'var(--accent-soft)'
                              : 'var(--bg-surface)',
                          color: isSelected
                            ? '#fff'
                            : isExamDay
                              ? 'var(--accent)'
                              : 'var(--text-secondary)',
                          fontSize: '0.8rem',
                          fontWeight: isSelected || isExamDay ? 700 : 500,
                          cursor: 'pointer',
                        }}
                      >
                        {Number(iso.slice(-2))}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowOptional((v) => !v)}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              color: 'var(--text-muted)',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            Course, branch or semester (optional)
            {showOptional ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showOptional && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8, marginTop: 8 }}>
              <input
                className="input"
                value={course}
                onChange={(e) => setCourse(e.target.value)}
                placeholder="Course (e.g. B.Tech)"
              />
              <input
                className="input"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Branch (e.g. Computer Science & Engineering)"
              />
              <input
                className="input"
                value={yearSemester}
                onChange={(e) => setYearSemester(e.target.value)}
                placeholder="Year / Semester"
              />
            </div>
          )}
        </div>

        {notice && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 10,
              border: `1px solid ${
                notice.kind === 'error'
                  ? 'var(--danger)'
                  : notice.kind === 'warning'
                    ? 'var(--warning)'
                    : 'var(--accent)'
              }`,
              background:
                notice.kind === 'error'
                  ? 'var(--danger-soft)'
                  : notice.kind === 'warning'
                    ? 'var(--warning-soft)'
                    : 'var(--accent-soft)',
              fontSize: '0.84rem',
              fontWeight: 600,
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{notice.text}</span>
          </div>
        )}

        <button type="submit" disabled={searching} className="btn btn-primary" style={{ height: 42 }}>
          <Search size={15} />
          {searching ? 'Searching...' : 'Find My Seat'}
        </button>
      </form>

      {result && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div className="panel" style={{ borderColor: 'var(--accent)', display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.96rem' }}>
                <Building2 size={16} style={{ color: 'var(--accent)' }} />
                Your Exam Seat
              </div>
              <span className="badge badge-safe">CONFIRMED</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
              <div style={{ padding: '11px 13px', borderRadius: 12, background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>BUILDING</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, marginTop: 3 }}>{result.building || '—'}</div>
              </div>
              <div style={{ padding: '11px 13px', borderRadius: 12, background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>FLOOR</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, marginTop: 3 }}>{result.floor || '—'}</div>
              </div>
              <div style={{ padding: '11px 13px', borderRadius: 12, background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>ROOM</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, marginTop: 3 }}>{result.room || '—'}</div>
              </div>
              <div style={{ padding: '11px 13px', borderRadius: 12, background: 'var(--accent-soft)', border: '1px solid var(--accent)' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--accent)' }}>SEAT NUMBER</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 800, marginTop: 3 }}>{result.seat || 'Not assigned'}</div>
              </div>
            </div>

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, display: 'grid', gap: 6 }}>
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
                  <div key={f.label} style={{ display: 'flex', gap: 10, fontSize: '0.82rem' }}>
                    <span style={{ color: 'var(--text-muted)', width: 88, flexShrink: 0 }}>{f.label}</span>
                    <span style={{ fontWeight: 600 }}>{f.value}</span>
                  </div>
                ))}
            </div>
          </div>

          {renderRoomMap(result)}
        </div>
      )}

      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
        Seating lookup powered by FindMySeat (Vishal Nimoliya)
      </div>
    </div>
  );
}
