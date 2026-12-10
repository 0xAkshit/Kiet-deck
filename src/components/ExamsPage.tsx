import { useEffect, useState } from 'react';
import {
  Award,
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  MapPin,
  Target,
} from 'lucide-react';
import {
  ExamSchedule,
  ExamScoreResponse,
  ExamSession,
  HallTicketOption,
  UserDetails,
} from '../types';
import {
  downloadHallTicket,
  getExamSchedule,
  getExamScore,
  getExamSessions,
  getHallTicketOptions,
} from '../services/api';
import { FindSeatPanel } from './FindSeatPanel';

interface ExamsPageProps {
  studentId?: number;
  userDetails?: UserDetails | null;
}

export function ExamsPage({ studentId, userDetails }: ExamsPageProps) {
  const [subTab, setSubTab] = useState<'schedule' | 'results' | 'tickets' | 'seating'>('schedule');

  const [exams, setExams] = useState<ExamSchedule[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);

  const [scores, setScores] = useState<ExamScoreResponse | null>(null);
  const [loadingScores, setLoadingScores] = useState(false);
  const [expandedSem, setExpandedSem] = useState<string | null>(null);
  const [targetCgpa, setTargetCgpa] = useState('8.75');
  const [whatIfSgpa, setWhatIfSgpa] = useState(9.0);

  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [selectedSession, setSelectedSession] = useState<number | ''>('');
  const [tickets, setTickets] = useState<HallTicketOption[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);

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

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: '1.5rem' }}>Exams, Results & Hall Tickets</h1>
          <p style={{ color: 'var(--text-muted)', margin: '4px 0 0', fontSize: '0.84rem' }}>
            Exam datesheet, SGPA breakdown, CGPA target calculator, hall tickets & seat lookup.
          </p>
        </div>

        <div className="segmented">
          {(
            [
              { id: 'schedule', label: 'Datesheet' },
              { id: 'results', label: 'Results & CGPA' },
              { id: 'tickets', label: 'Hall Tickets' },
              { id: 'seating', label: 'Find Seat' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`segmented-btn ${subTab === t.id ? 'active' : ''}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'schedule' && (
        loadingExams ? (
          <div className="courses-grid">
            {[0, 1, 2].map((k) => (
              <div key={k} className="skeleton" style={{ height: 150, borderRadius: 16 }} />
            ))}
          </div>
        ) : exams.length === 0 ? (
          <div className="panel" style={{ textAlign: 'center', padding: 44 }}>
            <Calendar size={32} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
            <h3>No Exams Scheduled</h3>
          </div>
        ) : (
          <div className="courses-grid view-enter">
            {exams.map((ex, idx) => {
              const days = daysUntil(ex.strExamDate);
              return (
                <div
                  key={`${ex.courseCode}-${idx}`}
                  className="panel panel-interactive stagger-item"
                  style={{ ['--i' as string]: Math.min(idx, 8), display: 'grid', gap: 8 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span className="badge badge-neutral mono">{ex.courseCode}</span>
                    {days !== null && days >= 0 && (
                      <span className={`badge mono ${days <= 3 ? 'badge-danger' : 'badge-warning'}`}>
                        {days === 0 ? 'Today' : `T-${days}d`}
                      </span>
                    )}
                  </div>
                  <h3 style={{ fontSize: '0.98rem' }}>{ex.courseName}</h3>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {ex.evalLevelComponentName || ex.courseComponentName} · {ex.examMode}
                  </div>
                  <div
                    style={{
                      paddingTop: 8,
                      borderTop: '1px solid var(--border)',
                      display: 'grid',
                      gap: 4,
                      fontSize: '0.8rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Calendar size={13} /> {ex.strExamDate} {ex.strExamTime ? `· ${ex.strExamTime}` : ''}
                    </div>
                    {ex.examVenueName && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <MapPin size={13} /> {ex.examVenueName}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {subTab === 'results' && (
        loadingScores ? (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className="two-col-grid">
              <div className="skeleton" style={{ height: 220, borderRadius: 16 }} />
              <div className="skeleton" style={{ height: 220, borderRadius: 16 }} />
            </div>
            <div className="skeleton" style={{ height: 64, borderRadius: 14 }} />
            <div className="skeleton" style={{ height: 64, borderRadius: 14 }} />
          </div>
        ) : !scores || !scores.studentSemesterWiseMarksDetailsList?.length ? (
          <div className="panel" style={{ textAlign: 'center', padding: 44 }}>
            <Award size={32} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
            <h3>No Results Published Yet</h3>
          </div>
        ) : (
          <div className="view-enter" style={{ display: 'grid', gap: 16 }}>
            <div className="two-col-grid">
              <div className="panel" style={{ display: 'grid', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
                      Cumulative GPA
                    </div>
                    <div className="display-num" style={{ fontSize: '2.2rem', fontWeight: 800, color: 'var(--accent)', lineHeight: 1.05, marginTop: 4 }}>
                      {scores.cgpa.toFixed(2)}
                    </div>
                  </div>
                  <span className="badge badge-neutral mono">{completedSems}/8 sems</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: 130, paddingTop: 10 }}>
                  {scores.studentSemesterWiseMarksDetailsList.map((sem, idx) => {
                    const heightPct = Math.max(15, (sem.sgpa / 10) * 100);
                    return (
                      <div
                        key={sem.semesterName}
                        style={{
                          flex: 1,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 5,
                          height: '100%',
                          justifyContent: 'flex-end',
                        }}
                      >
                        <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                          {sem.sgpa.toFixed(2)}
                        </span>
                        <div
                          className="sgpa-bar"
                          style={{
                            ['--i' as string]: idx,
                            width: '100%',
                            maxWidth: 44,
                            height: `${heightPct}%`,
                            borderRadius: '8px 8px 3px 3px',
                            background: 'linear-gradient(180deg, var(--accent-solid), var(--accent-hover))',
                          }}
                        />
                        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          {sem.semesterName.replace('Semester ', 'S')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="panel" style={{ display: 'grid', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: '0.92rem' }}>
                  <Target size={15} style={{ color: 'var(--accent)' }} />
                  CGPA Target & Next-Sem Simulator
                </div>

                <div>
                  <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                    Target Graduation CGPA
                  </label>
                  <div style={{ display: 'flex', gap: 10, marginTop: 5, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="number"
                      step="0.05"
                      min="4"
                      max="10"
                      className="input mono"
                      value={targetCgpa}
                      onChange={(e) => setTargetCgpa(e.target.value)}
                      style={{ maxWidth: 100 }}
                    />
                    <div style={{ fontSize: '0.82rem', fontWeight: 500, flex: '1 1 180px' }}>
                      {remainingSems === 0
                        ? 'All 8 semesters completed.'
                        : requiredSgpa > 10
                          ? `Needs ${requiredSgpa.toFixed(2)} SGPA (>10.0)`
                          : requiredSgpa <= 0
                            ? 'Target already secured.'
                            : `Need ${requiredSgpa.toFixed(2)} avg SGPA across next ${remainingSems}\u00A0sem(s).`}
                    </div>
                  </div>
                </div>

                <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 600 }}>
                    <span>Next Sem SGPA What-If:</span>
                    <span className="mono" style={{ color: 'var(--accent)' }}>{whatIfSgpa.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={10}
                    step={0.1}
                    value={whatIfSgpa}
                    onChange={(e) => setWhatIfSgpa(parseFloat(e.target.value))}
                    style={{ width: '100%', marginTop: 6, accentColor: 'var(--accent-solid)' }}
                  />
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                    New CGPA: <strong className="mono">{projectedCgpaWithWhatIf.toFixed(2)}</strong>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
              {scores.studentSemesterWiseMarksDetailsList.map((sem) => {
                const isOpen = expandedSem === sem.semesterName;
                return (
                  <div key={sem.semesterName} className="panel" style={{ padding: 0, overflow: 'hidden' }}>
                    <button
                      onClick={() => setExpandedSem(isOpen ? null : sem.semesterName)}
                      style={{
                        width: '100%',
                        padding: '13px 18px',
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--text-primary)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontWeight: 600, fontSize: '0.96rem' }}>{sem.semesterName}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {sem.studentMarksDetailsDTO.length} Subjects
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ textAlign: 'right' }}>
                          <span className="mono" style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--accent)' }}>
                            {sem.sgpa.toFixed(2)}
                          </span>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: 5 }}>SGPA</span>
                        </div>
                        {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </div>
                    </button>

                    {isOpen && (
                      <div
                        className="accordion-content"
                        style={{
                          padding: '12px 18px 16px',
                          borderTop: '1px solid var(--border)',
                          display: 'grid',
                          gap: 6,
                        }}
                      >
                        {sem.studentMarksDetailsDTO.map((sub, idx) => {
                          const comp =
                            sub.courseCompDTOList.find((c) => c.courseCompName === 'THEORY') ||
                            sub.courseCompDTOList[0];
                          const grade = comp?.compSessionLevelMarks?.[0]?.grade || '-';
                          const result = comp?.compSessionLevelMarks?.[0]?.result || 'PASS';
                          const isFail = result === 'FAIL' || grade === 'F';

                          return (
                            <div
                              key={`${sub.courseCode}-${idx}`}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '8px 12px',
                                borderRadius: 6,
                                background: 'var(--bg-elevated)',
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 500, fontSize: '0.86rem' }}>{sub.courseName}</div>
                                <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                  {sub.courseCode}
                                </div>
                              </div>
                              <span className={`badge mono ${isFail ? 'badge-danger' : 'badge-safe'}`}>
                                {grade}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )
      )}

      {subTab === 'tickets' && (
        <div className="panel" style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <h3 style={{ fontSize: '1rem' }}>Hall Tickets</h3>
              <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Download session admit cards as PDF.
              </p>
            </div>

            {sessions.length > 0 && (
              <select
                className="input"
                style={{ width: '100%', maxWidth: 320, minWidth: 0 }}
                value={selectedSession}
                onChange={(e) => handleSessionChange(Number(e.target.value))}
              >
                {sessions.map((s) => (
                  <option key={s.sessionId} value={s.sessionId}>
                    {s.sessionName}
                  </option>
                ))}
              </select>
            )}
          </div>

          {loadingTickets ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
              Fetching hall tickets...
            </div>
          ) : tickets.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
              No hall tickets available for this session.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {tickets.map((t) => (
                <div
                  key={t.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 14px',
                    borderRadius: 8,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <FileText size={17} style={{ color: 'var(--accent)' }} />
                    <span style={{ fontWeight: 500 }}>{t.title}</span>
                  </div>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => downloadHallTicket(t.id, t.title)}
                  >
                    <Download size={13} /> Download
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'seating' && <FindSeatPanel userDetails={userDetails} />}
    </div>
  );
}
