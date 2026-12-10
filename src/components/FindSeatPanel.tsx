import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  ChevronDown,
  ChevronUp,
  Grid,
  Hash,
  MapPin,
  RefreshCw,
  Search,
} from 'lucide-react';
import { getFindSeatExams, searchFindSeat } from '../services/api';
import {
  FindSeatBlock,
  FindSeatExam,
  FindSeatResult,
  UserDetails,
} from '../types';

interface FindSeatPanelProps {
  userDetails?: UserDetails | null;
}

const MAX_SEAT_BOXES = 400;

export function FindSeatPanel({ userDetails }: FindSeatPanelProps) {
  const defaultId =
    userDetails?.registrationNumber?.trim() || userDetails?.rollNumber?.trim() || '';

  const [exams, setExams] = useState<FindSeatExam[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<number | ''>('');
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
        prev && res.exams.some((e) => e.id === Number(prev)) ? prev : ''
      );
    } else {
      setSelectedExamId('');
    }
    setLoadingExams(false);
  }, []);

  useEffect(() => {
    loadExamList();
  }, [loadExamList]);

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const trimmed = rollNumber.trim();
    if (!trimmed) {
      setNotice({ kind: 'error', text: 'Please enter your Roll Number or Reg No.' });
      return;
    }
    if (exams.length > 1 && !selectedExamId) {
      setNotice({ kind: 'info', text: 'Please select your examination shift.' });
      return;
    }

    setSearching(true);
    setNotice(null);

    const res = await searchFindSeat({
      roll_number: trimmed,
      course,
      department,
      year_semester: yearSemester,
      exam_id: selectedExamId || null,
    });

    setSearching(false);

    if (res.status === 'ok' && res.result) {
      setResult(res.result);
      return;
    }

    setResult(null);

    switch (res.status) {
      case 'need_exam':
        if (res.exams?.length) setExams(res.exams);
        else loadExamList();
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
            'Multiple matches found. Fill Course, Branch or Semester below and try again.',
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
      <div className="panel" style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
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
                              const colNum = cIdx + 1;
                              const isMe = isMine && rowNum === pos.row && colNum === pos.col;
                              const hasColGap = colNum < blk.cols && colGaps.includes(colNum);

                              return (
                                <div key={`c-${colNum}`} style={{ display: 'inline-flex', alignItems: 'center' }}>
                                  <div
                                    title={isMe ? 'Your Seat' : `Row ${rowNum} Col ${colNum}`}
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
                                    <span>C{colNum}</span>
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
            onClick={loadExamList}
            className="btn btn-ghost btn-sm"
            title="Refresh published seating plans"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        {loadingExams ? (
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Checking published seating plans...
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
        ) : exams.length === 0 ? (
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
            No active seating plan published yet. Check back closer to exam time.
          </div>
        ) : exams.length === 1 ? (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 10,
              border: '1px solid var(--border-strong)',
              background: 'var(--bg-elevated)',
              fontSize: '0.82rem',
              color: 'var(--text-secondary)',
              fontWeight: 600,
            }}
          >
            {exams[0].name}
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 6 }}>
            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              SELECT EXAMINATION
            </label>
            <select
              className="input"
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">Choose your examination</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div style={{ display: 'grid', gap: 6 }}>
          <label htmlFor="seating-roll" style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
            Roll Number / Reg No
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
                  onClick={() => setRollNumber(regNo)}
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
                  onClick={() => setRollNumber(univRoll)}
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
