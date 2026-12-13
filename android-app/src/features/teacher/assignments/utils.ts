import type { ClassResultRow } from "../../classroom/classroom.types";

export interface AssignForm {
  title: string;
  dueAt: string;
  maxAttempts: number;
}
export const dueAtToUtc = (value: string) => new Date(`${value}+07:00`);
export function validateAssignSettings(form: AssignForm, now = new Date()) {
  const errors: Partial<Record<keyof AssignForm, string>> = {};
  if (!form.title.trim()) errors.title = "Vui lòng nhập tiêu đề";
  if (form.dueAt && (!Number.isFinite(+dueAtToUtc(form.dueAt)) || dueAtToUtc(form.dueAt) <= now))
    errors.dueAt = "Hạn nộp phải ở trong tương lai";
  if (!Number.isSafeInteger(form.maxAttempts) || form.maxAttempts < 1)
    errors.maxAttempts = "Số lần làm tối đa phải là số nguyên từ 1 trở lên";
  return errors;
}
export function getDeadlineStatus(dueAt: string | null, now = new Date()) {
  return !dueAt ? "Không có hạn" : Date.parse(dueAt) <= +now ? "Quá hạn" : "Còn hạn";
}
export function summarizeResults(rows: ClassResultRow[]) {
  const completed = rows.filter((row) => row.status === "completed");
  return {
    learnerCount: rows.length,
    completedCount: completed.length,
    average: completed.length
        ? completed.reduce((n, row) => n + (row.bestScore ?? 0), 0) / completed.length
        : null,
    total: rows[0]?.total ?? 0,
  };
}