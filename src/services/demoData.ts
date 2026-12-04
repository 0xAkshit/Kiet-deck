import {
  DashboardAttendance,
  ExamSchedule,
  ExamScoreResponse,
  ExamSession,
  HallTicketOption,
  Lecture,
  RegisteredCourse,
  StudentProfile,
  TimetableEvent,
  UserDetails,
} from '../types';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDMY(d: Date, time: string): string {
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${time}`;
}

function formatYMD(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const DEMO_USER_DETAILS: UserDetails = {
  fullName: 'Aarav Sharma',
  registrationNumber: '202401100400128',
  rollNumber: '2400290100042',
  branchShortName: 'CSE (AI & ML)',
  degreeName: 'B.Tech',
  semesterName: 'Semester V',
  admissionBatchName: '2024-2028',
  studentId: 90421,
  attendanceCourseComponentInfoList: [],
};

export const DEMO_PROFILE: StudentProfile = {
  fullName: 'Aarav Sharma',
  registrationNumber: '202401100400128',
  email: 'aarav.2428cse@kiet.edu',
  mobileNumber: '+91 98XXXXXX42',
};

export const DEMO_DASHBOARD: DashboardAttendance = {
  presentPerc: 77.1,
  absentPerc: 22.9,
};

export const DEMO_COURSES: RegisteredCourse[] = [
  {
    studentId: 90421,
    courseId: 101,
    courseCode: 'BCS501',
    courseName: 'Database Management Systems',
    studentCourseCompDetails: [
      {
        courseCompId: 1001,
        courseCompFacultyName: 'Dr. Ananya Verma',
        presentLecture: 32,
        totalLecture: 38,
        courseCompName: 'THEORY',
      },
    ],
  },
  {
    studentId: 90421,
    courseId: 102,
    courseCode: 'BCS502',
    courseName: 'Compiler Design',
    studentCourseCompDetails: [
      {
        courseCompId: 1002,
        courseCompFacultyName: 'Prof. Rohit Kulkarni',
        presentLecture: 24,
        totalLecture: 34,
        courseCompName: 'THEORY',
      },
    ],
  },
  {
    studentId: 90421,
    courseId: 103,
    courseCode: 'BCS503',
    courseName: 'Design & Analysis of Algorithms',
    studentCourseCompDetails: [
      {
        courseCompId: 1003,
        courseCompFacultyName: 'Dr. Meera Nair',
        presentLecture: 30,
        totalLecture: 36,
        courseCompName: 'THEORY',
      },
    ],
  },
  {
    studentId: 90421,
    courseId: 104,
    courseCode: 'BAI501',
    courseName: 'Machine Learning Foundations',
    studentCourseCompDetails: [
      {
        courseCompId: 1004,
        courseCompFacultyName: 'Dr. Vivek Mishra',
        presentLecture: 21,
        totalLecture: 35,
        courseCompName: 'THEORY',
      },
    ],
  },
  {
    studentId: 90421,
    courseId: 105,
    courseCode: 'BCS551',
    courseName: 'DBMS Practical Lab',
    studentCourseCompDetails: [
      {
        courseCompId: 1005,
        courseCompFacultyName: 'Ms. Neha Saxena',
        presentLecture: 13,
        totalLecture: 14,
        courseCompName: 'PRACTICAL',
      },
    ],
  },
  {
    studentId: 90421,
    courseId: 106,
    courseCode: 'BCS553',
    courseName: 'Algorithms & Problem Solving Lab',
    studentCourseCompDetails: [
      {
        courseCompId: 1006,
        courseCompFacultyName: 'Mr. Kartikeya Joshi',
        presentLecture: 11,
        totalLecture: 13,
        courseCompName: 'PRACTICAL',
      },
    ],
  },
];

const TOPIC_MAP: Record<number, string[]> = {
  101: [
    'B+ Trees & Indexing Strategies',
    'Serializability & Conflict Graphs',
    'Two-Phase Locking Protocol',
    'BCNF & Lossless Decomposition',
    'Relational Algebra & Joins',
    'ACID Properties & Recovery Logs',
  ],
  102: [
    'SLR & LALR(1) Parsing Tables',
    'First & Follow Sets Construction',
    'Syntax Directed Translation',
    'Lexical Analysis & NFA to DFA',
    'Three-Address Code Generation',
  ],
  103: [
    'Dynamic Programming: Matrix Chain',
    'Dijkstra & Bellman-Ford Shortest Path',
    'Greedy Huffman Coding',
    'Amortized Analysis & Disjoint Sets',
    'NP-Completeness & Reductions',
  ],
  104: [
    'Support Vector Machines & Kernels',
    'Bias-Variance Tradeoff & Regularization',
    'Decision Trees & Gini Impurity',
    'Gradient Descent Optimization',
    'Principal Component Analysis (PCA)',
  ],
  105: [
    'PL/SQL Triggers & Stored Procedures',
    'Query Execution Plan Tuning',
    'Normalized Schema Implementation',
  ],
  106: [
    'Segment Trees & Lazy Propagation',
    'Ford-Fulkerson Max Flow Lab',
    'Backtracking N-Queens Optimization',
  ],
};

export function getDemoLectures(courseId: number): Lecture[] {
  const course = DEMO_COURSES.find((c) => c.courseId === courseId);
  const comp = course?.studentCourseCompDetails[0];
  const total = comp?.totalLecture ?? 12;
  const present = comp?.presentLecture ?? 9;
  const topics = TOPIC_MAP[courseId] || ['Core Module Session'];

  const slots = ['09:10 AM - 10:00 AM', '10:00 AM - 10:50 AM', '11:40 AM - 12:30 PM', '02:00 PM - 02:50 PM'];
  const list: Lecture[] = [];
  const baseDate = new Date();

  let presentLeft = present;
  let absentLeft = Math.max(0, total - present);

  for (let i = 0; i < total; i++) {
    const d = new Date(baseDate);
    d.setDate(baseDate.getDate() - i * 2);
    if (d.getDay() === 0) d.setDate(d.getDate() - 2);
    if (d.getDay() === 6) d.setDate(d.getDate() - 1);

    let isPresent = true;
    if (absentLeft > 0 && (i % Math.max(2, Math.floor(total / absentLeft)) === 1 || presentLeft === 0)) {
      isPresent = false;
      absentLeft--;
    } else if (presentLeft > 0) {
      isPresent = true;
      presentLeft--;
    } else if (absentLeft > 0) {
      isPresent = false;
      absentLeft--;
    }

    list.push({
      planLecDate: formatYMD(d),
      topicCovered: topics[i % topics.length],
      attendance: isPresent ? 'PRESENT' : 'ABSENT',
      timeSlot: slots[i % slots.length],
    });
  }

  return list;
}

export function getDemoWeeklySchedule(): TimetableEvent[] {
  const events: TimetableEvent[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const dayPatterns = [
    [
      { code: 'BCS501', name: 'Database Management Systems', faculty: 'Dr. Ananya Verma', room: 'CS-204', start: '09:10:00', end: '10:00:00' },
      { code: 'BCS503', name: 'Design & Analysis of Algorithms', faculty: 'Dr. Meera Nair', room: 'CS-204', start: '10:00:00', end: '10:50:00' },
      { code: 'BAI501', name: 'Machine Learning Foundations', faculty: 'Dr. Vivek Mishra', room: 'AI-102', start: '11:10:00', end: '12:00:00' },
      { code: 'BCS551', name: 'DBMS Practical Lab', faculty: 'Ms. Neha Saxena', room: 'Lab-3B', start: '14:00:00', end: '15:40:00' },
    ],
    [
      { code: 'BCS502', name: 'Compiler Design', faculty: 'Prof. Rohit Kulkarni', room: 'CS-301', start: '09:10:00', end: '10:00:00' },
      { code: 'BCS501', name: 'Database Management Systems', faculty: 'Dr. Ananya Verma', room: 'CS-204', start: '10:50:00', end: '11:40:00' },
      { code: 'BAI501', name: 'Machine Learning Foundations', faculty: 'Dr. Vivek Mishra', room: 'AI-102', start: '13:30:00', end: '14:20:00' },
      { code: 'BCS553', name: 'Algorithms & Problem Solving Lab', faculty: 'Mr. Kartikeya Joshi', room: 'Lab-1A', start: '14:20:00', end: '16:00:00' },
    ],
    [
      { code: 'BCS503', name: 'Design & Analysis of Algorithms', faculty: 'Dr. Meera Nair', room: 'CS-204', start: '09:10:00', end: '10:00:00' },
      { code: 'BCS502', name: 'Compiler Design', faculty: 'Prof. Rohit Kulkarni', room: 'CS-301', start: '10:00:00', end: '10:50:00' },
      { code: 'BCS501', name: 'Database Management Systems', faculty: 'Dr. Ananya Verma', room: 'CS-204', start: '11:40:00', end: '12:30:00' },
    ],
  ];

  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const dow = d.getDay();

    if (dow === 0 || dow === 6) continue;

    const pattern = dayPatterns[(dow - 1) % dayPatterns.length];
    pattern.forEach((slot) => {
      events.push({
        type: 'CLASS',
        start: formatDMY(d, slot.start),
        end: formatDMY(d, slot.end),
        courseCode: slot.code,
        courseName: slot.name,
        facultyName: slot.faculty,
        classRoom: slot.room,
        title: slot.name,
        content: `${slot.code} · ${slot.room}`,
      });
    });
  }

  return events;
}

export function getDemoExamSchedule(): ExamSchedule[] {
  const addDaysStr = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  };

  return [
    {
      strExamDate: addDaysStr(6),
      courseName: 'Database Management Systems',
      courseCode: 'BCS501',
      evalLevelComponentName: 'End Semester Theory',
      strExamTime: '09:30 AM - 12:30 PM',
      examMode: 'Offline',
      examVenueName: 'Block-C Hall 201',
      courseComponentName: 'THEORY',
    },
    {
      strExamDate: addDaysStr(9),
      courseName: 'Design & Analysis of Algorithms',
      courseCode: 'BCS503',
      evalLevelComponentName: 'End Semester Theory',
      strExamTime: '09:30 AM - 12:30 PM',
      examMode: 'Offline',
      examVenueName: 'Block-C Hall 204',
      courseComponentName: 'THEORY',
    },
    {
      strExamDate: addDaysStr(12),
      courseName: 'Compiler Design',
      courseCode: 'BCS502',
      evalLevelComponentName: 'End Semester Theory',
      strExamTime: '09:30 AM - 12:30 PM',
      examMode: 'Offline',
      examVenueName: 'Block-B Hall 108',
      courseComponentName: 'THEORY',
    },
    {
      strExamDate: addDaysStr(15),
      courseName: 'Machine Learning Foundations',
      courseCode: 'BAI501',
      evalLevelComponentName: 'End Semester Theory',
      strExamTime: '01:30 PM - 04:30 PM',
      examMode: 'Offline',
      examVenueName: 'Block-A Auditorium',
      courseComponentName: 'THEORY',
    },
  ];
}

export const DEMO_EXAM_SCORE: ExamScoreResponse = {
  fullName: 'Aarav Sharma',
  enrollmentNo: '202401100400128',
  cgpa: 8.48,
  studentSemesterWiseMarksDetailsList: [
    {
      semesterName: 'Semester I',
      sgpa: 8.15,
      studentMarksDetailsDTO: [
        { courseCode: 'BAS101', courseName: 'Engineering Physics', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A', result: 'PASS', compEgp: 36, compCredits: 4 }] }] },
        { courseCode: 'BAS103', courseName: 'Engineering Mathematics-I', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A+', result: 'PASS', compEgp: 40, compCredits: 4 }] }] },
        { courseCode: 'BCS101', courseName: 'Programming for Problem Solving', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A', result: 'PASS', compEgp: 27, compCredits: 3 }] }] },
        { courseCode: 'BEE101', courseName: 'Fundamentals of Electrical Engg.', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'B+', result: 'PASS', compEgp: 24, compCredits: 3 }] }] },
      ],
    },
    {
      semesterName: 'Semester II',
      sgpa: 8.42,
      studentMarksDetailsDTO: [
        { courseCode: 'BAS202', courseName: 'Engineering Chemistry', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A', result: 'PASS', compEgp: 36, compCredits: 4 }] }] },
        { courseCode: 'BAS203', courseName: 'Engineering Mathematics-II', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A+', result: 'PASS', compEgp: 40, compCredits: 4 }] }] },
        { courseCode: 'BEC201', courseName: 'Fundamentals of Electronics', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A', result: 'PASS', compEgp: 27, compCredits: 3 }] }] },
      ],
    },
    {
      semesterName: 'Semester III',
      sgpa: 8.61,
      studentMarksDetailsDTO: [
        { courseCode: 'BCS301', courseName: 'Data Structures', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A+', result: 'PASS', compEgp: 40, compCredits: 4 }] }] },
        { courseCode: 'BCS302', courseName: 'Computer Organization & Architecture', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A', result: 'PASS', compEgp: 36, compCredits: 4 }] }] },
        { courseCode: 'BCS303', courseName: 'Discrete Structures & Theory of Logic', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A', result: 'PASS', compEgp: 27, compCredits: 3 }] }] },
      ],
    },
    {
      semesterName: 'Semester IV',
      sgpa: 8.74,
      studentMarksDetailsDTO: [
        { courseCode: 'BCS401', courseName: 'Operating Systems', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A+', result: 'PASS', compEgp: 40, compCredits: 4 }] }] },
        { courseCode: 'BCS402', courseName: 'Theory of Automata & Formal Languages', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A', result: 'PASS', compEgp: 36, compCredits: 4 }] }] },
        { courseCode: 'BCS403', courseName: 'Object Oriented Programming with Java', resultSort: 'PASS', courseCompDTOList: [{ courseCompName: 'THEORY', compSessionLevelMarks: [{ grade: 'A+', result: 'PASS', compEgp: 30, compCredits: 3 }] }] },
      ],
    },
  ],
};

export const DEMO_SESSIONS: ExamSession[] = [
  { sessionId: 20261, sessionName: '2026-27 Odd Semester (End Sem)' },
  { sessionId: 20252, sessionName: '2025-26 Even Semester (End Sem)' },
];

export const DEMO_HALL_TICKETS: Record<number, HallTicketOption[]> = {
  20261: [
    { id: 8801, title: 'B.Tech Sem V Regular Admit Card' },
    { id: 8802, title: 'Practical Viva Hall Ticket Sem V' },
  ],
  20252: [{ id: 7701, title: 'B.Tech Sem IV Regular Admit Card' }],
};
