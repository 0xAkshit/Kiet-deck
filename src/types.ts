export interface UserDetails {
  fullName: string;
  registrationNumber: string;
  rollNumber: string;
  branchShortName: string;
  degreeName: string;
  semesterName: string;
  admissionBatchName: string;
  studentId?: number;
  attendanceCourseComponentInfoList: unknown[];
}

export interface DashboardAttendance {
  presentPerc: number;
  absentPerc: number;
}

export interface CourseComponentDetail {
  courseCompId: number;
  courseCompFacultyName: string;
  presentLecture: number;
  totalLecture: number;
  courseCompName?: string;
}

export interface RegisteredCourse {
  studentId: number;
  courseId: number;
  courseCode: string;
  courseName: string;
  studentCourseCompDetails: CourseComponentDetail[];
}

export interface Lecture {
  planLecDate: string;
  topicCovered: string | null;
  attendance: 'PRESENT' | 'ABSENT' | string;
  timeSlot: string;
}

export interface TimetableEvent {
  type: 'CLASS' | 'HOLIDAY' | string;
  start: string; // DD/MM/YYYY HH:mm:ss
  end: string;
  courseName: string | null;
  facultyName: string | null;
  classRoom: string | null;
  courseCode: string | null;
  title: string;
  content: string;
}

export interface ExamSchedule {
  strExamDate: string;
  courseName: string;
  evalLevelComponentName: string;
  courseCode: string;
  strExamTime: string | null;
  examMode: string;
  examVenueName: string;
  courseComponentName: string;
  courseDetails?: string;
}

export interface ExamSession {
  sessionId: number;
  sessionName: string;
}

export interface HallTicketOption {
  id: number;
  title: string;
}

export interface ExamScoreComponent {
  courseCompName: string;
  compSessionLevelMarks: {
    grade: string;
    result: string;
    compEgp: number;
    compCredits: number;
  }[];
}

export interface ExamScoreSubject {
  courseCode: string;
  courseName: string;
  courseCompDTOList: ExamScoreComponent[];
  resultSort: string;
}

export interface ExamScoreSemester {
  semesterName: string;
  sgpa: number;
  studentMarksDetailsDTO: ExamScoreSubject[];
}

export interface ExamScoreResponse {
  studentSemesterWiseMarksDetailsList: ExamScoreSemester[];
  cgpa: number;
  fullName: string;
  enrollmentNo?: string;
}

export interface StudentProfile {
  fullName: string;
  registrationNumber: string;
  profilePhoto?: string;
  email?: string;
  mobileNumber?: string;
  [key: string]: unknown;
}

export type TodayStatus = 'PRESENT' | 'ABSENT' | 'PENDING' | 'SCHEDULED';

export type ThemeAccent = 'emerald' | 'ocean' | 'coral';

export interface LoginResult {
  token?: string;
  transactionId?: string;
  requiresOtp?: boolean;
  maskEmail?: string;
  cookie?: string;
  message?: string;
}

export interface FindSeatExam {
  id: number;
  name: string;
}

export interface FindSeatBlock {
  block: number;
  rows: number;
  cols: number;
  col_start?: number;
  col_gaps?: number[];
  row_gaps?: number[];
}

export interface FindSeatResult {
  building?: string;
  floor?: string;
  room?: string;
  seat?: string;
  exam_name?: string;
  roll_number?: string;
  exam_date?: string;
  exam_time?: string;
  course?: string;
  department?: string;
  year_semester?: string;
  seat_position?: {
    block?: number;
    row: number;
    col: number;
  };
  seat_grid?: {
    rows: number;
    cols: number;
  };
  seat_blocks?: FindSeatBlock[];
}

export interface FindSeatSearchResponse {
  status:
    | 'ok'
    | 'no_exam'
    | 'need_exam'
    | 'need_more'
    | 'not_found'
    | 'no_active_plan'
    | 'rate_limited'
    | 'invalid'
    | 'ambiguous'
    | 'error';
  message?: string;
  result?: FindSeatResult;
  exams?: FindSeatExam[];
  missing?: ('course' | 'department' | 'year_semester')[];
}
