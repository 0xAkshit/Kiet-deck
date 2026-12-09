import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Plane, ShieldAlert } from 'lucide-react';
import { RegisteredCourse, TimetableEvent } from '../types';
import { getAttendanceStats, parseCyberDate } from '../utils/attendance';

interface TripPlannerPageProps {
  courses: RegisteredCourse[];
  schedule: TimetableEvent[];
  targets: Record<number, number>;
}

export function TripPlannerPage({ courses, schedule, targets }: TripPlannerPageProps) {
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

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: '1.5rem' }}>Leave & Trip Impact Planner</h1>
          <p style={{ color: 'var(--text-muted)', margin: '4px 0 0', fontSize: '0.84rem' }}>
            Select date range to compute exact lecture losses and recovery classes.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { label: 'Today', days: 1 },
            { label: '2 Days', days: 2 },
            { label: '3 Days', days: 3 },
            { label: '5 Days', days: 5 },
          ].map((p) => (
            <button key={p.label} className="btn btn-ghost btn-sm" onClick={() => applyPreset(p.days)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontWeight: 600, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Plane size={15} style={{ color: 'var(--accent)' }} />
            14-Day Calendar
          </div>
          <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {startDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} →{' '}
            {effectiveEnd.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ({totalMissedLectures} missed)
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(74px, 1fr))',
            gap: 8,
          }}
        >
          {days.map((d) => {
            const isStart = d.getTime() === startDate.getTime();
            const isEnd = endDate ? d.getTime() === endDate.getTime() : false;
            const inRange = endDate ? d > startDate && d < endDate : false;
            const isSelected = isStart || isEnd;

            return (
              <button
                key={d.toISOString()}
                onClick={() => handleDayClick(d)}
                className="btn"
                style={{
                  display: 'block',
                  padding: '10px 6px',
                  borderRadius: 10,
                  border: `1px solid ${isSelected ? 'var(--accent)' : inRange ? 'var(--accent)' : 'var(--border)'}`,
                  background: isSelected
                    ? 'linear-gradient(180deg, var(--accent-solid), var(--accent-hover))'
                    : inRange
                      ? 'var(--accent-soft)'
                      : 'var(--bg-elevated)',
                  color: isSelected ? '#fff' : 'var(--text-primary)',
                  boxShadow: isSelected ? '0 4px 12px -2px rgba(234, 88, 12, 0.3)' : 'none',
                  cursor: 'pointer',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '0.68rem', fontWeight: 600, opacity: 0.8 }}>
                  {d.toLocaleDateString('en-US', { month: 'short' })}
                </div>
                <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700 }}>{d.getDate()}</div>
                <div style={{ fontSize: '0.68rem', opacity: 0.8 }}>
                  {d.toLocaleDateString('en-US', { weekday: 'short' })}
                </div>
              </button>
            );
          })}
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
