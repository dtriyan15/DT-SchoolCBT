export type QuestionType =
  | 'multiple_choice'
  | 'complex_mc'
  | 'true_false'
  | 'matching'
  | 'short_answer';

export interface SchoolProfile {
  name: string;
  institutionType: 'Sekolah' | 'Madrasah';
  npsn: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  kkm: number;
  headmasterName: string;
  address: string;
  logoUrl?: string;
}

export interface QuestionOption {
  id: string;
  label: string;
  text: string;
  imageUrl?: string;
}

export interface TrueFalseStatement {
  id: string;
  text: string;
  isTrue: boolean;
}

export interface MatchingItem {
  id: string;
  text: string;
}

export interface Question {
  id: string;
  examId: string;
  orderIndex: number;
  type: QuestionType;
  subject: string;
  stimulus?: string;
  stimulusImageUrl?: string;
  prompt: string;
  points: number;
  explanation?: string;
  options?: QuestionOption[];
  correctOptionId?: string;
  correctOptionIds?: string[];
  statements?: TrueFalseStatement[];
  leftItems?: MatchingItem[];
  rightItems?: MatchingItem[];
  correctPairs?: Record<string, string>;
  acceptedAnswers?: string[];
  isNumeric?: boolean;
}

export interface SanitizedQuestion {
  id: string;
  examId: string;
  orderIndex: number;
  type: QuestionType;
  subject: string;
  stimulus?: string;
  stimulusImageUrl?: string;
  prompt: string;
  points: number;
  options?: QuestionOption[];
  statements?: { id: string; text: string }[];
  leftItems?: MatchingItem[];
  rightItems?: MatchingItem[];
  isNumeric?: boolean;
}

export interface Student {
  id: string;
  nis: string;
  name: string;
  className: string;
  room: string;
  seatNumber: string;
  accessCode: string;
}

export interface ExamSchedule {
  id: string;
  title: string;
  subject: string;
  token: string;
  durationMinutes: number;
  startTime: string;
  endTime: string;
  status: 'draft' | 'active' | 'closed';
  maxViolations: number;
  showResultToStudent: boolean;
  showReviewToStudent: boolean;
  randomizeQuestions: boolean;
}

export type StudentAnswerValue =
  | { type: 'multiple_choice'; optionId: string }
  | { type: 'complex_mc'; optionIds: string[] }
  | { type: 'true_false'; values: Record<string, boolean> }
  | { type: 'matching'; pairs: Record<string, string> }
  | { type: 'short_answer'; text: string };

export type ViolationType =
  | 'fullscreen_exit'
  | 'tab_switch'
  | 'window_blur'
  | 'shortcut_blocked';

export interface ViolationLog {
  id: string;
  type: ViolationType;
  message: string;
  timestamp: string;
}

export interface QuestionGradeResult {
  questionId: string;
  orderIndex: number;
  type: QuestionType;
  prompt: string;
  earnedPoints: number;
  maxPoints: number;
  status: 'correct' | 'partial' | 'wrong' | 'unanswered';
  userAnswerSummary: string;
  correctAnswerSummary: string;
  explanation?: string;
}

export interface ExamSession {
  id: string;
  examId: string;
  studentId: string;
  studentNis: string;
  studentName: string;
  className: string;
  status: 'in_progress' | 'locked' | 'submitted';
  startedAt: string;
  submittedAt: string | null;
  lastSyncedAt: string;
  answers: Record<string, StudentAnswerValue>;
  doubtfulQuestionIds: string[];
  violationCount: number;
  violationLogs: ViolationLog[];
  score: number | null;
  maxScore: number | null;
  percentage: number | null;
  passed: boolean | null;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  gradingBreakdown: QuestionGradeResult[];
}

export type SyncStatus = 'saved_local' | 'syncing' | 'synced_cloud' | 'offline_queued';

export interface SupabaseTableCheck {
  table: string;
  exists: boolean;
  rowCount: number | null;
  error?: string;
}

export interface SupabaseTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  tables: SupabaseTableCheck[];
  testedAt: string;
}

export interface SupabaseConfigPublic {
  url: string;
  anonKey: string;
  hasServiceRoleKey: boolean;
  serviceRoleKeyMask: string;
  autoSyncEnabled: boolean;
  source: 'env' | 'runtime' | 'unconfigured';
  lastTestedAt: string | null;
  lastTestResult: SupabaseTestResult | null;
  lastSyncedAt: string | null;
}

export interface SupabaseSyncReport {
  ok: boolean;
  syncedAt: string;
  counts: {
    schoolProfiles: number;
    students: number;
    exams: number;
    questions: number;
    sessions: number;
    violationLogs: number;
  };
  message: string;
}

export interface GoogleSheetsTabMapping {
  schoolTab: string;
  studentsTab: string;
  questionsTab: string;
  examsTab: string;
  recapTab: string;
}

export interface GoogleSheetsIntegrationConfig {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  tabs: GoogleSheetsTabMapping;
  lastSyncedAt: string | null;
}


