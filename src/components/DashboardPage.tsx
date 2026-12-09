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
import { AttendanceRing } from './AttendanceRing';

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
          <h1 style={{ fontSize: '1.5rem' }}>{userDetails?.fullName || 'Attendance Ledger'}</h1>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 5, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {userDetails?.branchShortName && (
              <span className="badge badge-neutral">{userDetails.branchShortName}</span>
            )}
            {userDetails?.semesterName && <span>{userDetails.semesterName}</span>}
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
            <Download size={13} /> Export CSV
          </button>
        </div>
      </div>

      {/* Split Overview: Overall Metric + Today's Bunk Advisor */}
      <div className="split-hero">
        {/* Left: Overall Attendance Breakdown */}
        <div
          className="panel"
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 18,
            backgroundImage: 'radial-gradient(320px 180px at 100% 0%, var(--accent-soft), transparent 70%)',
          }}
        >
          <div className="hero-metrics-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0, flex: 1 }}>
              <AttendanceRing percentage={summary.overallPct} size={96} strokeWidth={8} label="Overall" />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {summary.hasSim ? 'Simulated Aggregate' : 'Aggregate Attendance'}
                </div>
                <div className="mono" style={{ fontSize: '0.92rem', fontWeight: 600, marginTop: 6, color: 'var(--text-primary)' }}>
                  {summary.totalPresent} <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>/ {summary.totalHeld} lectures</span>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                  {summary.overallStats.message}
                </div>
              </div>
            </div>

            <span className={`badge ${summary.riskCount === 0 ? 'badge-safe' : 'badge-warning'}`} style={{ whiteSpace: 'nowrap', flexShrink: 0, alignSelf: 'flex-start' }}>
              {summary.safeCount}/{courses.length} on track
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
                  opacity: 0.5,
                }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: 7 }}>
              <span>{summary.overallStats.eligibilityLabel}</span>
              <span className="mono">75% target line</span>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 10,
            }}
          >
            <div className="stat-tile">
              <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', fontWeight: 600 }}>Eligible ≥75%</div>
              <div className="display-num" style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--safe)', marginTop: 2 }}>
                {courses.filter((c) => {
                  const d = c.studentCourseCompDetails?.[0];
                  return d && (d.presentLecture / Math.max(1, d.totalLecture)) * 100 >= 75;
                }).length}
              </div>
            </div>
            <div className="stat-tile">
              <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', fontWeight: 600 }}>Condone 65–75%</div>
              <div className="display-num" style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--warning)', marginTop: 2 }}>
                {courses.filter((c) => {
                  const d = c.studentCourseCompDetails?.[0];
                  if (!d || d.totalLecture === 0) return false;
                  const p = (d.presentLecture / d.totalLecture) * 100;
                  return p >= 65 && p < 75;
                }).length}
              </div>
            </div>
            <div className="stat-tile">
              <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', fontWeight: 600 }}>At Risk &lt;65%</div>
              <div className="display-num" style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--danger)', marginTop: 2 }}>
                {courses.filter((c) => {
                  const d = c.studentCourseCompDetails?.[0];
                  return d && d.totalLecture > 0 && (d.presentLecture / d.totalLecture) * 100 < 65;
                }).length}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Today's Bunk Advisor */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Today’s Bunk Advisor
            </div>
            <span className="badge badge-neutral mono">
              {todayAdvisor.length} {todayAdvisor.length === 1 ? 'class' : 'classes'}
            </span>
          </div>

          {todayAdvisor.length === 0 ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '28px 16px',
                borderRadius: 12,
                background: 'var(--bg-elevated)',
                border: '1px dashed var(--border-strong)',
                color: 'var(--text-muted)',
                fontSize: '0.85rem',
                textAlign: 'center',
              }}
            >
              No classes scheduled today. Good day to catch up or relax.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {todayAdvisor.map((item, idx) => (
                <div
                  key={`${item.event.courseCode}-${idx}`}
                  className="stagger-item"
                  style={{
                    ['--i' as string]: Math.min(idx, 7),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                    borderLeft: `3px solid ${item.canSkip ? 'var(--safe)' : 'var(--danger)'}`,
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 7, flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--accent)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                        {formatTime12(parseCyberDate(item.event.start))}
                      </span>
                      <span style={{ fontWeight: 600, fontSize: '0.86rem', lineHeight: 1.3 }}>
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
              style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 33, paddingTop: 7, paddingBottom: 7 }}
              placeholder="Filter subjects or code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="segmented">
            {(['all', 'safe', 'warning', 'danger'] as const).map((id) => (
              <button
                key={id}
                onClick={() => setFilter(id)}
                className={`segmented-btn ${filter === id ? 'active' : ''}`}
                style={{ textTransform: 'capitalize' }}
              >
                {id}
              </button>
            ))}
          </div>
        </div>

        <div className="segmented" style={{ alignSelf: 'flex-start' }}>
          <button
            className={`segmented-btn ${viewMode === 'table' ? 'active' : ''}`}
            onClick={() => setViewMode('table')}
          >
            <List size={14} /> Ledger
          </button>
          <button
            className={`segmented-btn ${viewMode === 'cards' ? 'active' : ''}`}
            onClick={() => setViewMode('cards')}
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
          {filteredCourses.map((course, idx) => {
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
              <div
                key={course.courseId}
                className="panel panel-interactive stagger-item"
                style={{
                  ['--i' as string]: Math.min(idx, 8),
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  borderTop: `3px solid ${color}`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                      <span className="badge badge-neutral mono">{course.courseCode}</span>
                      {hasNote && <StickyNote size={12} style={{ color: 'var(--accent)' }} />}
                      {offset && (
                        <span className="badge badge-accent mono">
                          +{offset.present}/{offset.total}
                        </span>
                      )}
                    </div>
                    <h3
                      style={{ fontSize: '1.02rem', cursor: 'pointer', lineHeight: 1.3 }}
                      onClick={() => onSelectCourse(course)}
                    >
                      {course.courseName}
                    </h3>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 3 }}>
                      {detail.courseCompFacultyName}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div className="display-num" style={{ fontSize: '1.45rem', fontWeight: 800, color, lineHeight: 1 }}>
                      {stats.percentage.toFixed(1)}%
                    </div>
                    <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4 }}>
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
                    paddingTop: 11,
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
