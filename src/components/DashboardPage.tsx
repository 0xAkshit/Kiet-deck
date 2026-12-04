import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  LayoutGrid,
  List,
  Minus,
  Plus,
  RotateCcw,
  Search,
  StickyNote,
} from 'lucide-react';
import {
  DashboardAttendance,
  RegisteredCourse,
  TimetableEvent,
  TodayStatus,
  UserDetails,
} from '../types';
import {
  buildTodayBunkAdvisor,
  exportAttendanceCSV,
  formatTime12,
  getAttendanceStats,
  getCourseNote,
  parseCyberDate,
} from '../utils/attendance';

interface DashboardPageProps {
  userDetails: UserDetails | null;
  dashboard: DashboardAttendance | null;
  courses: RegisteredCourse[];
  schedule: TimetableEvent[];
  todayStatusMap: Record<number, TodayStatus>;
  targets: Record<number, number>;
  onSelectCourse: (course: RegisteredCourse) => void;
}

export function DashboardPage({
  userDetails,
  dashboard,
  courses,
  schedule,
  todayStatusMap,
  targets,
  onSelectCourse,
}: DashboardPageProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'safe' | 'warning' | 'danger'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>(() =>
    typeof window !== 'undefined' && window.innerWidth <= 768 ? 'cards' : 'table'
  );
  const [simOffsets, setSimOffsets] = useState<Record<number, { present: number; total: number }>>({});

  const adjustSim = (courseId: number, attended: boolean) => {
    setSimOffsets((prev) => {
      const cur = prev[courseId] || { present: 0, total: 0 };
      return {
        ...prev,
        [courseId]: {
          present: cur.present + (attended ? 1 : 0),
          total: cur.total + 1,
        },
      };
    });
  };

  const resetSim = (courseId: number) => {
    setSimOffsets((prev) => {
      const copy = { ...prev };
      delete copy[courseId];
      return copy;
    });
  };

  const summary = useMemo(() => {
    let totalPresent = 0;
    let totalHeld = 0;
    let safeCount = 0;
    let riskCount = 0;

    courses.forEach((c) => {
      const d = c.studentCourseCompDetails?.[0];
      const baseP = d?.presentLecture || 0;
      const baseT = d?.totalLecture || 0;
      const offset = simOffsets[c.courseId] || { present: 0, total: 0 };
      const p = baseP + offset.present;
      const t = baseT + offset.total;
      totalPresent += p;
      totalHeld += t;
      const target = targets[c.courseId] || 75;
      const st = getAttendanceStats(p, t, target);
      if (st.status === 'safe') safeCount++;
      else riskCount++;
    });

    const computedPct = totalHeld > 0 ? (totalPresent / totalHeld) * 100 : dashboard?.presentPerc || 0;
    const hasSim = Object.keys(simOffsets).length > 0;
    const overallPct = hasSim ? computedPct : (dashboard?.presentPerc ?? computedPct);
    const overallStats = getAttendanceStats(totalPresent, totalHeld, 75);

    return { totalPresent, totalHeld, safeCount, riskCount, overallPct, hasSim, overallStats };
  }, [courses, dashboard, simOffsets, targets]);

  const todayAdvisor = useMemo(
    () => buildTodayBunkAdvisor(courses, schedule, targets),
    [courses, schedule, targets]
  );

  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      const q = search.trim().toLowerCase();
      if (q && !c.courseName.toLowerCase().includes(q) && !c.courseCode.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === 'all') return true;
      const d = c.studentCourseCompDetails?.[0];
      const off = simOffsets[c.courseId] || { present: 0, total: 0 };
      const st = getAttendanceStats(
        (d?.presentLecture || 0) + off.present,
        (d?.totalLecture || 0) + off.total,
        targets[c.courseId] || 75
      );
      return st.status === filter;
    });
  }, [courses, search, filter, simOffsets, targets]);

  const renderTodayBadge = (status?: TodayStatus) => {
    if (!status) return <span style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>—</span>;
    if (status === 'PRESENT') {
      return (
        <span className="badge badge-safe">
          <CheckCircle2 size={11} /> Present
        </span>
      );
    }
    if (status === 'ABSENT') {
      return (
        <span className="badge badge-danger">
          <AlertTriangle size={11} /> Absent
        </span>
      );
    }
    if (status === 'SCHEDULED') {
      return (
        <span className="badge badge-accent">
          <Clock size={11} /> Upcoming
        </span>
      );
    }
    return (
      <span className="badge badge-warning">
        <Clock size={11} /> Pending
      </span>
    );
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {/* Top Header Strip */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.35rem' }}>{userDetails?.fullName || 'Attendance Ledger'}</h1>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            <span>{userDetails?.branchShortName}</span>
            <span>·</span>
            <span>{userDetails?.semesterName}</span>
            {userDetails?.admissionBatchName && (
              <>
                <span>·</span>
                <span className="mono">{userDetails.admissionBatchName}</span>
              </>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {summary.hasSim && (
            <button className="btn btn-ghost btn-sm" onClick={() => setSimOffsets({})}>
              <RotateCcw size={13} /> Reset What-If
            </button>
          )}
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => exportAttendanceCSV(courses, userDetails?.fullName || 'KIET_Student')}
          >
            <Download size={13} /> CSV
          </button>
        </div>
      </div>

      {/* Split Overview: Overall Metric + Today's Bunk Advisor */}
      <div className="split-hero">
        {/* Left: Overall Attendance Breakdown */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {summary.hasSim ? 'Simulated Aggregate' : 'Aggregate Attendance'}
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px 10px', flexWrap: 'wrap', marginTop: 6 }}>
                <span
                  className="mono"
                  style={{
                    fontSize: '2.25rem',
                    fontWeight: 700,
                    lineHeight: 1,
                    color:
                      summary.overallPct >= 75
                        ? 'var(--safe)'
                        : summary.overallPct >= 65
                          ? 'var(--warning)'
                          : 'var(--danger)',
                  }}
                >
                  {summary.overallPct.toFixed(1)}%
                </span>
                <span className="mono" style={{ fontSize: '0.84rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  {summary.totalPresent}/{summary.totalHeld} lectures
                </span>
              </div>
            </div>

            <span className={`badge ${summary.riskCount === 0 ? 'badge-safe' : 'badge-warning'}`} style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
              {summary.safeCount}/{courses.length} above target
            </span>
          </div>

          <div>
            <div className="progress-track" style={{ height: 8 }}>
              <div
                className="progress-fill"
                style={{
                  width: `${Math.min(100, summary.overallPct)}%`,
                  background:
                    summary.overallPct >= 75
                      ? 'var(--safe)'
                      : summary.overallPct >= 65
                        ? 'var(--warning)'
                        : 'var(--danger)',
                }}
              />
              <div
                title="75% Eligibility Line"
                style={{
                  position: 'absolute',
                  left: '75%',
                  top: 0,
                  bottom: 0,
                  width: 2,
                  background: 'var(--text-primary)',
                  opacity: 0.45,
                }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 8 }}>
              <span>{summary.overallStats.message}</span>
              <span className="mono">75% threshold</span>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 10,
              paddingTop: 12,
              borderTop: '1px solid var(--border)',
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Eligible (≥75%)</div>
              <div className="mono" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--safe)' }}>
                {courses.filter((c) => {
                  const d = c.studentCourseCompDetails?.[0];
                  return d && (d.presentLecture / Math.max(1, d.totalLecture)) * 100 >= 75;
                }).length}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Condone (65-75%)</div>
              <div className="mono" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--warning)' }}>
                {courses.filter((c) => {
                  const d = c.studentCourseCompDetails?.[0];
                  if (!d || d.totalLecture === 0) return false;
                  const p = (d.presentLecture / d.totalLecture) * 100;
                  return p >= 65 && p < 75;
                }).length}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Detain Risk (&lt;65%)</div>
              <div className="mono" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--danger)' }}>
                {courses.filter((c) => {
                  const d = c.studentCourseCompDetails?.[0];
                  return d && d.totalLecture > 0 && (d.presentLecture / d.totalLecture) * 100 < 65;
                }).length}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Today's Bunk Advisor */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Today’s Bunk Advisor
            </div>
            <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              {todayAdvisor.length} {todayAdvisor.length === 1 ? 'class' : 'classes'} today
            </span>
          </div>

          {todayAdvisor.length === 0 ? (
            <div style={{ padding: '24px 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              No classes scheduled today. Good day to catch up or relax.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {todayAdvisor.map((item, idx) => (
                <div
                  key={`${item.event.courseCode}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 7, flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: '0.73rem', fontWeight: 600, color: 'var(--accent)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                        {formatTime12(parseCyberDate(item.event.start))}
                      </span>
                      <span style={{ fontWeight: 600, fontSize: '0.85rem', lineHeight: 1.3 }}>
                        {item.event.courseName}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      {item.event.classRoom || 'Room TBA'} · {item.reason}
                    </div>
                  </div>
                  <span
                    className={`badge ${item.canSkip ? 'badge-safe' : 'badge-danger'}`}
                    style={{ flexShrink: 0 }}
                  >
                    {item.canSkip ? 'Skip OK' : 'Attend'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Controls Row */}
      <div className="controls-bar">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', flex: '1 1 260px', minWidth: 0 }}>
          <div className="search-wrap">
            <Search
              size={14}
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7 }}
              placeholder="Filter subjects or code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {(['all', 'safe', 'warning', 'danger'] as const).map((id) => (
              <button
                key={id}
                onClick={() => setFilter(id)}
                className="btn btn-sm"
                style={{
                  background: filter === id ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                  color: filter === id ? 'var(--text-primary)' : 'var(--text-muted)',
                  borderColor: 'var(--border)',
                  textTransform: 'capitalize',
                }}
              >
                {id}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'inline-flex', padding: 2, borderRadius: 7, background: 'var(--bg-subtle)', alignSelf: 'flex-start' }}>
          <button
            className="btn btn-sm"
            onClick={() => setViewMode('table')}
            style={{
              background: viewMode === 'table' ? 'var(--bg-surface)' : 'transparent',
              color: viewMode === 'table' ? 'var(--text-primary)' : 'var(--text-muted)',
              boxShadow: viewMode === 'table' ? 'var(--shadow-sm)' : 'none',
            }}
          >
            <List size={14} /> Ledger
          </button>
          <button
            className="btn btn-sm"
            onClick={() => setViewMode('cards')}
            style={{
              background: viewMode === 'cards' ? 'var(--bg-surface)' : 'transparent',
              color: viewMode === 'cards' ? 'var(--text-primary)' : 'var(--text-muted)',
              boxShadow: viewMode === 'cards' ? 'var(--shadow-sm)' : 'none',
            }}
          >
            <LayoutGrid size={14} /> Cards
          </button>
        </div>
      </div>

      {/* Subject List: Ledger Table OR Cards */}
      {filteredCourses.length === 0 ? (
        <div className="panel" style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
          No courses match your filter.
        </div>
      ) : viewMode === 'table' ? (
        <div className="panel-tight ledger-table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Classes</th>
                <th>Attendance</th>
                <th>Guidance</th>
                <th>Today</th>
                <th>What-If</th>
                <th style={{ textAlign: 'right' }}>Log</th>
              </tr>
            </thead>
            <tbody>
              {filteredCourses.map((course) => {
                const detail = course.studentCourseCompDetails?.[0];
                if (!detail) return null;

                const offset = simOffsets[course.courseId];
                const present = (detail.presentLecture || 0) + (offset?.present || 0);
                const total = (detail.totalLecture || 0) + (offset?.total || 0);
                const target = targets[course.courseId] || 75;
                const stats = getAttendanceStats(present, total, target);
                const hasNote = Boolean(getCourseNote(course.courseId));
                const color =
                  stats.status === 'safe'
                    ? 'var(--safe)'
                    : stats.status === 'warning'
                      ? 'var(--warning)'
                      : 'var(--danger)';

                return (
                  <tr key={course.courseId}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                          {course.courseCode}
                        </span>
                        {hasNote && <StickyNote size={12} style={{ color: 'var(--accent)' }} />}
                        {offset && (
                          <span className="badge badge-accent mono" style={{ fontSize: '0.68rem' }}>
                            +{offset.present}/{offset.total}
                          </span>
                        )}
                      </div>
                      <div
                        style={{ fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer', marginTop: 2 }}
                        onClick={() => onSelectCourse(course)}
                      >
                        {course.courseName}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {detail.courseCompFacultyName}
                      </div>
                    </td>

                    <td className="mono" style={{ fontWeight: 600 }}>
                      {present}/{total}
                    </td>

                    <td style={{ minWidth: 130 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="mono" style={{ fontWeight: 700, color, width: 52 }}>
                          {stats.percentage.toFixed(1)}%
                        </span>
                        <div className="progress-track" style={{ width: 64 }}>
                          <div
                            className="progress-fill"
                            style={{ width: `${Math.min(100, stats.percentage)}%`, background: color }}
                          />
                        </div>
                      </div>
                    </td>

                    <td>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600, color }}>{stats.message}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {stats.eligibilityLabel} {target !== 75 ? `· Goal ${target}%` : ''}
                      </div>
                    </td>

                    <td>{renderTodayBadge(todayStatusMap[course.courseId])}</td>

                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => adjustSim(course.courseId, true)}
                          title="Simulate +1 Present"
                        >
                          <Plus size={12} />
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => adjustSim(course.courseId, false)}
                          title="Simulate +1 Bunk"
                        >
                          <Minus size={12} />
                        </button>
                        {offset && (
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => resetSim(course.courseId)}
                            title="Reset"
                          >
                            <RotateCcw size={12} />
                          </button>
                        )}
                      </div>
                    </td>

                    <td style={{ textAlign: 'right' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => onSelectCourse(course)}>
                        Open <ArrowUpRight size={12} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="courses-grid">
          {filteredCourses.map((course) => {
            const detail = course.studentCourseCompDetails?.[0];
            if (!detail) return null;

            const offset = simOffsets[course.courseId];
            const present = (detail.presentLecture || 0) + (offset?.present || 0);
            const total = (detail.totalLecture || 0) + (offset?.total || 0);
            const target = targets[course.courseId] || 75;
            const stats = getAttendanceStats(present, total, target);
            const color =
              stats.status === 'safe'
                ? 'var(--safe)'
                : stats.status === 'warning'
                  ? 'var(--warning)'
                  : 'var(--danger)';

            return (
              <div key={course.courseId} className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <span className="badge badge-neutral mono">{course.courseCode}</span>
                      {offset && (
                        <span className="badge badge-accent mono">
                          +{offset.present}/{offset.total}
                        </span>
                      )}
                    </div>
                    <h3
                      style={{ fontSize: '0.98rem', cursor: 'pointer' }}
                      onClick={() => onSelectCourse(course)}
                    >
                      {course.courseName}
                    </h3>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      {detail.courseCompFacultyName}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 700, color }}>
                      {stats.percentage.toFixed(1)}%
                    </div>
                    <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {present}/{total}
                    </div>
                  </div>
                </div>

                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${Math.min(100, stats.percentage)}%`, background: color }} />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color }}>{stats.message}</span>
                  {renderTodayBadge(todayStatusMap[course.courseId])}
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingTop: 10,
                    borderTop: '1px solid var(--border)',
                    marginTop: 'auto',
                  }}
                >
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => adjustSim(course.courseId, true)}>
                      <Plus size={12} /> Attend
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => adjustSim(course.courseId, false)}>
                      <Minus size={12} /> Bunk
                    </button>
                    {offset && (
                      <button className="btn btn-ghost btn-sm" onClick={() => resetSim(course.courseId)}>
                        <RotateCcw size={12} />
                      </button>
                    )}
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={() => onSelectCourse(course)}>
                    Lectures <ArrowUpRight size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
