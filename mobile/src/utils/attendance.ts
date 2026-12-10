import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { RegisteredCourse, TimetableEvent } from '../types';

export interface AttendanceStats {
  percentage: number;
  status: 'safe' | 'warning' | 'danger';
  eligibilityLabel: 'Exam Eligible' | 'Condone Zone' | 'Detention Risk';
  canMiss: number;
  mustAttend: number;
  message: string;
}

export function getAttendanceStats(
  present: number,
  total: number,
  targetPct = 75
): AttendanceStats {
  if (total === 0) {
    return {
      percentage: 100,
      status: 'safe',
      eligibilityLabel: 'Exam Eligible',
      canMiss: 0,
      mustAttend: 0,
      message: 'No classes held yet.',
    };
  }

  const pct = (present / total) * 100;
  const target = Math.max(1, Math.min(99, targetPct)) / 100;

  let status: 'safe' | 'warning' | 'danger' = 'safe';
  if (pct < targetPct && pct >= targetPct - 10) status = 'warning';
  else if (pct < targetPct - 10) status = 'danger';

  const eligibilityLabel =
    pct >= 75 ? 'Exam Eligible' : pct >= 65 ? 'Condone Zone' : 'Detention Risk';

  if (pct >= targetPct) {
    const canMiss = Math.max(0, Math.floor(present / target - total));
    return {
      percentage: pct,
      status,
      eligibilityLabel,
      canMiss,
      mustAttend: 0,
      message:
        canMiss > 0
          ? `Can skip ${canMiss} ${canMiss === 1 ? 'class' : 'classes'}`
          : 'At edge — attend next',
    };
  }

  const mustAttend = Math.max(1, Math.ceil((target * total - present) / (1 - target)));
  return {
    percentage: pct,
    status,
    eligibilityLabel,
    canMiss: 0,
    mustAttend,
    message: `Need next ${mustAttend} ${mustAttend === 1 ? 'class' : 'classes'}`,
  };
}

export interface TodayAdvisorItem {
  event: TimetableEvent;
  course?: RegisteredCourse;
  canSkip: boolean;
  currentPct: number;
  afterSkipPct: number;
  reason: string;
  timeStatus: 'live' | 'upcoming' | 'done';
}

export function buildTodayBunkAdvisor(
  courses: RegisteredCourse[],
  schedule: TimetableEvent[],
  targets: Record<number, number>
): TodayAdvisorItem[] {
  const today = new Date();
  const todayEvents = schedule
    .filter((e) => e.type !== 'HOLIDAY' && isSameDay(parseCyberDate(e.start), today))
    .sort((a, b) => parseCyberDate(a.start).getTime() - parseCyberDate(b.start).getTime());

  return todayEvents.map((ev) => {
    const code = ev.courseCode?.trim().toUpperCase();
    const course = courses.find((c) => c.courseCode.trim().toUpperCase() === code);
    const timeStatus = getNextClassStatus(ev);

    if (!course || !course.studentCourseCompDetails?.[0]) {
      return {
        event: ev,
        canSkip: true,
        currentPct: 100,
        afterSkipPct: 100,
        reason: 'No attendance record linked',
        timeStatus,
      };
    }

    const d = course.studentCourseCompDetails[0];
    const target = targets[course.courseId] || 75;
    const currentStats = getAttendanceStats(d.presentLecture, d.totalLecture, target);
    const afterSkip = getAttendanceStats(d.presentLecture, d.totalLecture + 1, target);
    const canSkip = afterSkip.percentage >= target;

    return {
      event: ev,
      course,
      canSkip,
      currentPct: currentStats.percentage,
      afterSkipPct: afterSkip.percentage,
      reason: canSkip
        ? `Safe to skip (${afterSkip.percentage.toFixed(1)}% after)`
        : `Attend (drops to ${afterSkip.percentage.toFixed(1)}%)`,
      timeStatus,
    };
  });
}

export function parseCyberDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  if (/^\d{2}[/-]\d{2}[/-]\d{4}/.test(dateStr)) {
    const [datePart, timePart = '00:00:00'] = dateStr.split(' ');
    const [d, m, y] = datePart.split(/[/-]/).map(Number);
    const [hh = 0, mm = 0, ss = 0] = timePart.split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm, ss);
  }
  return new Date(dateStr.replace(' ', 'T'));
}

export function formatTime12(date: Date): string {
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export async function exportAttendanceCSV(courses: RegisteredCourse[], studentName: string): Promise<void> {
  const headers = [
    'Course Code',
    'Course Name',
    'Faculty',
    'Present',
    'Total',
    'Percentage',
    'Eligibility',
    'Recommendation',
  ];
  const rows = courses.map((c) => {
    const d = c.studentCourseCompDetails?.[0];
    const present = d?.presentLecture || 0;
    const total = d?.totalLecture || 0;
    const stats = getAttendanceStats(present, total, 75);
    return [
      c.courseCode,
      `"${c.courseName.replace(/"/g, '""')}"`,
      `"${(d?.courseCompFacultyName || 'N/A').replace(/"/g, '""')}"`,
      present,
      total,
      `${stats.percentage.toFixed(1)}%`,
      `"${stats.eligibilityLabel}"`,
      `"${stats.message}"`,
    ].join(',');
  });

  const csv = [headers.join(','), ...rows].join('\n');
  const safeStudent = studentName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const file = new File(Paths.cache, `${safeStudent}_Attendance_Report.csv`);
  file.create({ overwrite: true });
  file.write(csv);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: 'Export Attendance CSV',
    });
  }
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function getNextClassStatus(
  event: TimetableEvent,
  now = new Date()
): 'live' | 'upcoming' | 'done' {
  const start = parseCyberDate(event.start);
  const end = parseCyberDate(event.end);
  if (now >= start && now <= end) return 'live';
  if (now < start) return 'upcoming';
  return 'done';
}

export async function getCourseNote(courseId: number): Promise<string> {
  try {
    return (await AsyncStorage.getItem(`kd_note_${courseId}`)) || '';
  } catch {
    return '';
  }
}

export async function getAllCourseNotes(courseIds: number[]): Promise<Record<number, string>> {
  const result: Record<number, string> = {};
  await Promise.all(
    courseIds.map(async (id) => {
      const val = await getCourseNote(id);
      if (val.trim()) result[id] = val;
    })
  );
  return result;
}

export async function saveCourseNote(courseId: number, note: string): Promise<void> {
  if (!note.trim()) {
    await AsyncStorage.removeItem(`kd_note_${courseId}`);
  } else {
    await AsyncStorage.setItem(`kd_note_${courseId}`, note);
  }
}
