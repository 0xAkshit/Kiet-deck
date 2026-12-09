import { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, StickyNote, Target, X, XCircle } from 'lucide-react';
import { Lecture, RegisteredCourse } from '../types';
import { getLectureWiseAttendance } from '../services/api';
import { getAttendanceStats, getCourseNote, saveCourseNote } from '../utils/attendance';
import { AttendanceRing } from './AttendanceRing';

interface CourseDetailsModalProps {
  course: RegisteredCourse;
  targetPct: number;
  onUpdateTarget: (courseId: number, nextTarget: number) => void;
  onClose: () => void;
}

export function CourseDetailsModal({
  course,
  targetPct,
  onUpdateTarget,
  onClose,
}: CourseDetailsModalProps) {
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | 'PRESENT' | 'ABSENT'>('ALL');
  const [draftTarget, setDraftTarget] = useState(String(targetPct));
  const [note, setNote] = useState(() => getCourseNote(course.courseId));
  const [noteSaved, setNoteSaved] = useState(false);

  const detail = course.studentCourseCompDetails?.[0];
  const present = detail?.presentLecture || 0;
  const total = detail?.totalLecture || 0;
  const stats = getAttendanceStats(present, total, targetPct);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!detail) {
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
  }, [course, detail]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const filtered = lectures.filter((l) => {
    if (filter === 'ALL') return true;
    return l.attendance === filter;
  });

  const handleSaveTarget = () => {
    const val = Math.max(50, Math.min(99, Number(draftTarget) || 75));
    setDraftTarget(String(val));
    onUpdateTarget(course.courseId, val);
  };

  const handleSaveNote = () => {
    saveCourseNote(course.courseId, note);
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 1600);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label={course.courseName}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile sheet grip */}
        <div className="sheet-grip-wrap">
          <div
            style={{
              width: 36,
              height: 4,
              borderRadius: 999,
              background: 'var(--border-strong)',
            }}
          />
        </div>

        {/* Header */}
        <div
          style={{
            padding: '14px 16px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
            <AttendanceRing percentage={stats.percentage} size={56} strokeWidth={5} />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                <span className="badge badge-neutral mono">{course.courseCode}</span>
                <span className="badge badge-neutral">{stats.eligibilityLabel}</span>
              </div>
              <h3 style={{ fontSize: '1.06rem', lineHeight: 1.25 }}>{course.courseName}</h3>
              {detail?.courseCompFacultyName && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>
                  {detail.courseCompFacultyName}
                </div>
              )}
            </div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close" style={{ flexShrink: 0, alignSelf: 'flex-start' }}>
            <X size={16} />
          </button>
        </div>

        {/* Target & Summary Bar */}
        <div
          style={{
            padding: '10px 16px',
            background: 'var(--bg-elevated)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>
            {stats.message} · <span className="mono">{present}/{total}</span> lectures
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Target size={14} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Target %</span>
            <input
              type="number"
              min={50}
              max={99}
              value={draftTarget}
              onChange={(e) => setDraftTarget(e.target.value)}
              className="input mono"
              style={{ width: 62, padding: '5px 6px', textAlign: 'center', fontWeight: 600 }}
            />
            <button className="btn btn-primary btn-sm" onClick={handleSaveTarget} style={{ whiteSpace: 'nowrap' }}>
              Apply
            </button>
          </div>
        </div>

        {/* Personal Subject Note */}
        <div
          style={{
            padding: '10px 16px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <StickyNote size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            className="input"
            placeholder="Quick note or reminder..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ padding: '7px 10px', minHeight: 36, minWidth: 0, flex: 1 }}
          />
          <button
            className="btn btn-ghost btn-sm"
            onClick={handleSaveNote}
            style={{ whiteSpace: 'nowrap', flexShrink: 0, minHeight: 36 }}
          >
            {noteSaved ? 'Saved' : 'Save Note'}
          </button>
        </div>

        {/* Filter & Streak */}
        <div
          style={{
            padding: '10px 16px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div className="segmented">
            {(['ALL', 'PRESENT', 'ABSENT'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                className={`segmented-btn ${filter === tab ? 'active' : ''}`}
              >
                {tab === 'ALL'
                  ? `All (${lectures.length})`
                  : tab === 'PRESENT'
                    ? `Present (${lectures.filter((l) => l.attendance === 'PRESENT').length})`
                    : `Absent (${lectures.filter((l) => l.attendance === 'ABSENT').length})`}
              </button>
            ))}
          </div>

          {lectures.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 3 }} title="Recent classes (newest left)">
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginRight: 4 }}>
                Last {Math.min(12, lectures.length)}:
              </span>
              {lectures.slice(0, 12).map((l, idx) => (
                <span
                  key={idx}
                  style={{
                    width: 6,
                    height: 14,
                    borderRadius: 2,
                    background: l.attendance === 'PRESENT' ? 'var(--safe)' : 'var(--danger)',
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Lecture List */}
        <div style={{ padding: '12px 16px 20px', overflowY: 'auto', display: 'grid', gap: 8 }}>
          {loading ? (
            <div style={{ display: 'grid', gap: 8 }}>
              {[0, 1, 2, 3].map((k) => (
                <div key={k} className="skeleton" style={{ height: 56, borderRadius: 10 }} />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
              No records for this filter.
            </div>
          ) : (
            filtered.map((lec, idx) => {
              const isPresent = lec.attendance === 'PRESENT';
              const dateObj = new Date(`${lec.planLecDate}T12:00:00`);
              const formattedDate = isNaN(dateObj.getTime())
                ? lec.planLecDate
                : dateObj.toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  });

              return (
                <div
                  key={`${lec.planLecDate}-${idx}`}
                  className="stagger-item"
                  style={{
                    ['--i' as string]: Math.min(idx, 8),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 500, fontSize: '0.88rem', lineHeight: 1.35 }}>
                      {lec.topicCovered || 'Regular Class'}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '4px 12px',
                        fontSize: '0.75rem',
                        color: 'var(--text-muted)',
                        marginTop: 4,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                        <Calendar size={12} />
                        {formattedDate}
                      </span>
                      {lec.timeSlot && (
                        <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                          <Clock size={12} />
                          {lec.timeSlot}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className={`badge ${isPresent ? 'badge-safe' : 'badge-danger'}`} style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                    {isPresent ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                    {lec.attendance}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
