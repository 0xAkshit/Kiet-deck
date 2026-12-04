import { useMemo, useState } from 'react';
import { CalendarDays, Clock, Columns, List, MapPin, Radio, User2 } from 'lucide-react';
import { TimetableEvent } from '../types';
import { formatTime12, getNextClassStatus, isSameDay, parseCyberDate } from '../utils/attendance';

interface TimetablePageProps {
  schedule: TimetableEvent[];
}

export function TimetablePage({ schedule }: TimetablePageProps) {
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
    return schedule.find((e) => e.type === 'HOLIDAY' && isSameDay(parseCyberDate(e.start), selectedDay));
  }, [schedule, selectedDay]);

  const weekdays = useMemo(() => {
    return days.filter((d) => d.getDay() !== 0 && d.getDay() !== 6);
  }, [days]);

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: '1.35rem' }}>Weekly Timetable</h1>
          <p style={{ color: 'var(--text-muted)', margin: '3px 0 0', fontSize: '0.84rem' }}>
            Synced 7-day class schedule from CyberVidya.
          </p>
        </div>

        <div style={{ display: 'inline-flex', padding: 2, borderRadius: 7, background: 'var(--bg-subtle)' }}>
          <button
            className="btn btn-sm"
            onClick={() => setViewMode('day')}
            style={{
              background: viewMode === 'day' ? 'var(--bg-surface)' : 'transparent',
              color: viewMode === 'day' ? 'var(--text-primary)' : 'var(--text-muted)',
              boxShadow: viewMode === 'day' ? 'var(--shadow-sm)' : 'none',
            }}
          >
            <List size={14} /> Day View
          </button>
          <button
            className="btn btn-sm"
            onClick={() => setViewMode('week')}
            style={{
              background: viewMode === 'week' ? 'var(--bg-surface)' : 'transparent',
              color: viewMode === 'week' ? 'var(--text-primary)' : 'var(--text-muted)',
              boxShadow: viewMode === 'week' ? 'var(--shadow-sm)' : 'none',
            }}
          >
            <Columns size={14} /> Week Matrix
          </button>
        </div>
      </div>

      {viewMode === 'week' ? (
        <div
          className="week-matrix"
          style={{
            gridTemplateColumns: undefined,
          }}
        >
          {weekdays.map((d) => {
            const evs = schedule
              .filter((e) => e.type !== 'HOLIDAY' && isSameDay(parseCyberDate(e.start), d))
              .sort((a, b) => parseCyberDate(a.start).getTime() - parseCyberDate(b.start).getTime());
            const isToday = isSameDay(d, new Date());

            return (
              <div
                key={d.toISOString()}
                className="panel"
                style={{
                  padding: 14,
                  borderColor: isToday ? 'var(--accent)' : 'var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
                  <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                    {d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                  </span>
                  {isToday && <span className="badge badge-accent">Today</span>}
                </div>

                {evs.length === 0 ? (
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '16px 0' }}>No classes</div>
                ) : (
                  evs.map((ev, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 7,
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent)', fontWeight: 600 }}>
                        {formatTime12(parseCyberDate(ev.start))}
                      </div>
                      <div style={{ fontWeight: 600, fontSize: '0.84rem', marginTop: 2 }}>
                        {ev.courseName || ev.title}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 3 }}>
                        {ev.courseCode} · {ev.classRoom || 'Room TBA'}
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          {/* 7-day Strip */}
          <div className="day-strip">
            {days.map((d, idx) => {
              const active = idx === selectedDayIdx;
              const count = schedule.filter((e) => e.type !== 'HOLIDAY' && isSameDay(parseCyberDate(e.start), d)).length;
              return (
                <button
                  key={d.toISOString()}
                  onClick={() => setSelectedDayIdx(idx)}
                  className="panel"
                  style={{
                    padding: '10px 8px',
                    cursor: 'pointer',
                    textAlign: 'center',
                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                    background: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      textTransform: 'uppercase',
                      color: active ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                  >
                    {idx === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' })}
                  </div>
                  <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700, margin: '2px 0' }}>
                    {d.getDate()}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {count} <span className="hide-mobile">{count === 1 ? 'class' : 'classes'}</span>
                    <span className="mobile-only">cls</span>
                  </div>
                </button>
              );
            })}
          </div>

          {holidayEvent ? (
            <div className="panel" style={{ textAlign: 'center', padding: 44 }}>
              <span className="badge badge-safe" style={{ marginBottom: 8 }}>Holiday</span>
              <h3>{holidayEvent.title || 'Campus Holiday'}</h3>
              <p style={{ color: 'var(--text-muted)', marginTop: 4 }}>{holidayEvent.content}</p>
            </div>
          ) : dayEvents.length === 0 ? (
            <div className="panel" style={{ textAlign: 'center', padding: 44 }}>
              <CalendarDays size={32} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
              <h3>No Classes Scheduled</h3>
              <p style={{ color: 'var(--text-muted)', marginTop: 4 }}>
                {selectedDay.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })} is free.
              </p>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {dayEvents.map((ev, i) => {
                const start = parseCyberDate(ev.start);
                const end = parseCyberDate(ev.end);
                const status = selectedDayIdx === 0 ? getNextClassStatus(ev) : 'upcoming';
                const isLive = status === 'live';

                return (
                  <div
                    key={`${ev.courseCode}-${ev.start}-${i}`}
                    className="panel timetable-row"
                    style={{
                      borderLeft: `3px solid ${isLive ? 'var(--safe)' : status === 'done' ? 'var(--border-strong)' : 'var(--accent)'}`,
                      opacity: status === 'done' ? 0.68 : 1,
                    }}
                  >
                    <div>
                      <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: '0.88rem' }}>
                        <Clock size={13} style={{ color: 'var(--accent)' }} />
                        {formatTime12(start)}
                      </div>
                      <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginLeft: 19, marginTop: 2 }}>
                        to {formatTime12(end)}
                      </div>
                    </div>

                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                        {ev.courseCode && <span className="badge badge-neutral mono">{ev.courseCode}</span>}
                        {isLive && (
                          <span className="badge badge-safe">
                            <Radio size={11} /> LIVE
                          </span>
                        )}
                        {status === 'done' && <span className="badge badge-neutral">Done</span>}
                      </div>
                      <div style={{ fontWeight: 600, fontSize: '0.98rem' }}>{ev.courseName || ev.title}</div>
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 14,
                          marginTop: 5,
                          fontSize: '0.8rem',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {ev.facultyName && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <User2 size={13} /> {ev.facultyName}
                          </span>
                        )}
                        {ev.classRoom && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <MapPin size={13} /> {ev.classRoom}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
