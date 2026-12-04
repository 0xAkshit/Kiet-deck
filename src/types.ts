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
