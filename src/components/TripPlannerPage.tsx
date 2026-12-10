import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import { RegisteredCourse, TimetableEvent } from '../types';
import { getAttendanceStats, parseCyberDate } from '../utils/attendance';

interface TripPlannerPageProps {
  courses: RegisteredCourse[];
  schedule: TimetableEvent[];
  targets: Record<number, number>;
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

export function TripPlannerPage({ courses, schedule, targets }: TripPlannerPageProps) {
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

    if (picked < startDate) {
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
          type: 'danger' as const,
          icon: ShieldAlert,
          title: `Risk Alert: ${dangerList.length} subject(s) drop below target`,
          detail: `Affected: ${dangerList.map((d) => d.course.courseCode).join(', ')}. Consider attending partial days.`,
        }
      : cautionList.length > 0
        ? {
            type: 'warning' as const,
            icon: AlertCircle,
            title: 'Borderline Safe',
            detail: `All subjects stay above target, though ${cautionList.map((c) => c.course.courseCode).join(', ')} will sit within 5%.`,
          }
        : {
            type: 'safe' as const,
            icon: CheckCircle2,
            title: 'Safe to Take Leave',
            detail: 'All subjects stay comfortably above your attendance target.',
          };

  const startMs = startDate.getTime();
  const endMs = endDate.getTime();
  const todayMs = today.getTime();

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div>
        <h1 style={{ fontSize: '1.5rem' }}>Leave & Trip Impact Planner</h1>
        <p style={{ color: 'var(--text-muted)', margin: '4px 0 0', fontSize: '0.84rem' }}>
          Choose your From Date and To Date to compute exact missed lectures and recovery classes.
        </p>
      </div>

      <div className="panel" style={{ display: 'grid', gap: 14 }}>
        {/* From Date -> To Date interactive cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto 1fr',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <button
            type="button"
            onClick={() => focusField('from')}
            style={{
              textAlign: 'left',
              padding: '12px 14px',
              borderRadius: 12,
              border: `1px solid ${pickingField === 'from' ? 'var(--accent)' : 'var(--border)'}`,
              background: pickingField === 'from' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              cursor: 'pointer',
              display: 'grid',
              gap: 3,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                color: pickingField === 'from' ? 'var(--accent)' : 'var(--text-muted)',
              }}
            >
              <Calendar size={13} /> FROM DATE
            </div>
            <div className="mono" style={{ fontSize: '1rem', fontWeight: 700 }}>
              {startDate.toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {startDate.toLocaleDateString('en-US', { weekday: 'long' })}
            </div>
          </button>

          <ArrowRight size={17} style={{ color: 'var(--text-muted)' }} />

          <button
            type="button"
            onClick={() => focusField('to')}
            style={{
              textAlign: 'left',
              padding: '12px 14px',
              borderRadius: 12,
              border: `1px solid ${pickingField === 'to' ? 'var(--accent)' : 'var(--border)'}`,
              background: pickingField === 'to' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              cursor: 'pointer',
              display: 'grid',
              gap: 3,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                color: pickingField === 'to' ? 'var(--accent)' : 'var(--text-muted)',
              }}
            >
              <Calendar size={13} /> TO DATE
            </div>
            <div className="mono" style={{ fontSize: '1rem', fontWeight: 700 }}>
              {endDate.toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {endDate.toLocaleDateString('en-US', { weekday: 'long' })}
            </div>
          </button>
        </div>

        {/* Prompt & range summary */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '9px 12px',
            borderRadius: 10,
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
          }}
        >
          <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
            {pickingField === 'from'
              ? 'Click any date below to set From Date'
              : 'Now click an end date below for To Date'}
          </span>
          <span className="mono" style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--accent)' }}>
            {daySpanCount} {daySpanCount === 1 ? 'day' : 'days'} · {totalMissedLectures} missed
          </span>
        </div>

        {/* Month header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <button
            type="button"
            disabled={!canGoPrevMonth}
            onClick={() => shiftMonth(-1)}
            className="btn btn-ghost btn-sm"
            aria-label="Previous month"
          >
            <ChevronLeft size={16} />
          </button>

          <strong style={{ fontSize: '0.95rem' }}>
            {viewMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </strong>

          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="btn btn-ghost btn-sm"
            aria-label="Next month"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        {/* 7-column month calendar */}
        <div style={{ display: 'grid', gap: 5 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 5 }}>
            {WEEKDAYS.map((w) => (
              <div
                key={w}
                style={{
                  textAlign: 'center',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  color: w === 'Sun' ? 'var(--danger)' : 'var(--text-muted)',
                  paddingBottom: 2,
                }}
              >
                {w}
              </div>
            ))}
          </div>

          {calendarWeeks.map((week, rowIdx) => (
            <div
              key={`row-${rowIdx}`}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 5 }}
            >
              {week.map((d, colIdx) => {
                if (!d) {
                  return <div key={`empty-${rowIdx}-${colIdx}`} style={{ height: 40 }} />;
                }

                const dMs = d.getTime();
                const isPast = dMs < todayMs;
                const isToday = dMs === todayMs;
                const isStart = dMs === startMs;
                const isEnd = dMs === endMs;
                const isSelected = isStart || isEnd;
                const inRange = dMs > startMs && dMs < endMs;

                return (
                  <button
                    key={dateKey(d)}
                    type="button"
                    disabled={isPast}
                    onClick={() => handleCalendarDayPress(d)}
                    className="mono"
                    style={{
                      height: 40,
                      borderRadius: 10,
                      border: `1px solid ${
                        isSelected || inRange
                          ? 'var(--accent)'
                          : isToday
                            ? 'var(--border-strong)'
                            : 'var(--border)'
                      }`,
                      background: isSelected
                        ? 'linear-gradient(180deg, var(--accent-solid), var(--accent-hover))'
                        : inRange
                          ? 'var(--accent-soft)'
                          : 'var(--bg-elevated)',
                      color: isSelected
                        ? '#fff'
                        : d.getDay() === 0
                          ? 'var(--text-muted)'
                          : 'var(--text-primary)',
                      fontSize: '0.88rem',
                      fontWeight: isSelected ? 700 : 600,
                      opacity: isPast ? 0.32 : 1,
                      cursor: isPast ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span>{d.getDate()}</span>
                    {isToday && !isSelected && (
                      <span
                        style={{
                          width: 4,
                          height: 4,
                          borderRadius: 99,
                          background: 'var(--accent)',
                          marginTop: 1,
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div
        className="panel"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          background:
            verdict.type === 'safe'
              ? 'var(--safe-soft)'
              : verdict.type === 'warning'
                ? 'var(--warning-soft)'
                : 'var(--danger-soft)',
          borderColor:
            verdict.type === 'safe'
              ? 'var(--safe)'
              : verdict.type === 'warning'
                ? 'var(--warning)'
                : 'var(--danger)',
        }}
      >
        <verdict.icon
          size={20}
          style={{
            flexShrink: 0,
            color:
              verdict.type === 'safe'
                ? 'var(--safe)'
                : verdict.type === 'warning'
                  ? 'var(--warning)'
                  : 'var(--danger)',
          }}
        />
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{verdict.title}</div>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2 }}>{verdict.detail}</div>
        </div>
      </div>

      <div className="courses-grid">
        {projections.map((item, idx) => {
          const drop = item.currentPct - item.projectedPct;
          const color =
            item.projectedPct >= item.target
              ? 'var(--safe)'
              : item.projectedPct >= item.target - 10
                ? 'var(--warning)'
                : 'var(--danger)';

          return (
            <div
              key={item.course.courseId}
              className="panel panel-interactive stagger-item"
              style={{
                ['--i' as string]: Math.min(idx, 8),
                display: 'grid',
                gap: 10,
                borderTop: `3px solid ${color}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <span className="badge badge-neutral mono">{item.course.courseCode}</span>
                  <h3 style={{ fontSize: '0.96rem', marginTop: 5 }}>{item.course.courseName}</h3>
                </div>
                <span className={`badge mono ${item.missedCount > 0 ? 'badge-warning' : 'badge-neutral'}`}>
                  -{item.missedCount}
                </span>
              </div>

              <div className="mono" style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)', textDecoration: drop > 0 ? 'line-through' : 'none' }}>
                  {item.currentPct.toFixed(1)}%
                </span>
                <span style={{ color: 'var(--text-muted)' }}>→</span>
                <span style={{ fontSize: '1.25rem', fontWeight: 700, color }}>
                  {item.projectedPct.toFixed(1)}%
                </span>
                {drop > 0 && (
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--danger)' }}>
                    (-{drop.toFixed(1)}%)
                  </span>
                )}
              </div>

              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${Math.min(100, item.projectedPct)}%`, background: color }} />
              </div>

              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {item.recoveryNeeded > 0
                  ? `Recovery: attend next ${item.recoveryNeeded} straight classes for ${item.target}%.`
                  : `Stays above ${item.target}% (${item.present}/${item.total + item.missedCount}).`}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
