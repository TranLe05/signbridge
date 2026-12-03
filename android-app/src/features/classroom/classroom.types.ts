export type Role = "owner" | "teacher" | "learner";
export type DemoRole = Role | "teacher-invited" | "teacher-inactive" | "learner-unassigned";
export type Scenario = "normal" | "empty" | "slow" | "error" | "plan-inactive" | "session-expired";
export type MemberStatus = "invited" | "active" | "inactive";
export type AssignmentStatus = "todo" | "completed" | "closed";
export interface Member {
  memberId: string;
  email: string;
  displayName: string | null;
  role: Role;
  status: MemberStatus;
}
export interface User extends Member {
  organizationId: string;
}
export type Teacher = Pick<Member, "memberId" | "email" | "displayName">;
export type Enrollment = Omit<Member, "role">;
export interface Organization {
  organizationId: string;
  name: string;
  seatLimit: number;
  seatsUsed: number;
  subscriptionActive: boolean;
}
export interface ClassSummary {
  classId: string;
  name: string;
  teacher: Teacher | null;
  learnerCount: number;
  assignedCount: number;
  completedCount: number;
}
export interface ClassInput {
  name: string;
  teacherMemberId?: string;
}
export interface LearnerClass {
  classId: string;
  name: string;
  teacher: Omit<Teacher, "memberId"> | null;
  assignmentCount: number;
}
export interface Category {
  categoryId: string;
  name: string;
  signCount: number;
}
export interface AssignInput {
  categoryId: string;
  title: string;
  dueAt?: string;
  maxAttempts?: number;
}
export interface CreatedAssignment {
  assignmentId: string;
  totalItems: number;
  maxAttempts: number;
}
export interface LearnerAssignment {
  assignmentId: string;
  classId: string;
  title: string;
  dueAt: string | null;
  status: AssignmentStatus;
  attemptsUsed: number;
  maxAttempts: number;
  bestScore: number | null;
}
export interface Question {
  itemId: string;
  videoUrl: string | null;
  motionUrl: string | null;
  options: { signId: string; word: string }[];
}
export interface AssignmentDetail {
  assignmentId: string;
  questions: Question[];
  attemptsUsed: number;
  maxAttempts: number;
  canRetry: boolean;
}
export interface SubmissionInput {
  attemptNo: number;
  answers: { itemId: string; selectedSignId: string }[];
}
export interface Submission {
  attemptNo: number;
  score: number;
  bestScore: number;
  total: number;
  attemptsLeft: number;
  completedAt: string;
}
export interface LearnerResult {
  assignmentId: string;
  title: string;
  bestScore: number;
  total: number;
  attemptsUsed: number;
  completedAt: string;
}
export interface ClassResultRow {
  memberId: string;
  email: string;
  displayName: string | null;
  status: AssignmentStatus;
  bestScore: number | null;
  total: number;
  attemptsUsed: number;
}
export interface ClassResult {
  assignmentId: string;
  title: string;
  dueAt: string | null;
  maxAttempts: number;
  learners: ClassResultRow[];
}
export type ProgressClass = Pick<
    ClassSummary,
    "classId" | "name" | "teacher" | "assignedCount" | "completedCount"
>;
export interface Progress {
  days: 7 | 30;
  from: string;
  to: string;
  assignedCount: number;
  completedCount: number;
  completionRate: number;
  classes: ProgressClass[];
}
export interface ResponseMeta {
  requestId: string;
  timestamp: string;
}
export interface SuccessEnvelope<T> {
  data: T;
  meta: ResponseMeta;
}