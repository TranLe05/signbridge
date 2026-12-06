import type { LearnerAssignment, Question, SubmissionInput } from "../classroom/classroom.types";

export const scoreLabel = (score: number | null, total: number) =>
    score === null ? "—" : `${score}/${total}`;
export function getAssignmentAction(
    item: LearnerAssignment,
    canRetry: boolean,
    now = new Date(),
): { label: string; disabled: boolean; reason?: string } {
  if (item.status === "closed")
    return { label: "Đã quá hạn", disabled: true, reason: "Bài đã quá hạn nộp" };
  if (item.status === "todo") return { label: "Bắt đầu", disabled: false };
  if (canRetry && item.attemptsUsed > 0) return { label: "Làm lại", disabled: false };
  if (item.attemptsUsed >= item.maxAttempts)
    return { label: "Hết lượt làm", disabled: true, reason: "Hết lượt làm" };
  if (item.dueAt && Date.parse(item.dueAt) <= +now)
    return { label: "Đã quá hạn", disabled: true, reason: "Đã quá hạn" };
  return { label: "Làm lại", disabled: true, reason: "Gói của công ty đã hết hạn" };
}
export type Answers = Record<string, string>;
export function answeredItems(questions: Question[], answers: Answers): SubmissionInput["answers"] {
  return questions.flatMap((q) =>
      q.options.some((o) => o.signId === answers[q.itemId])
          ? [{ itemId: q.itemId, selectedSignId: answers[q.itemId] }]
          : [],
  );
}
export function countUnanswered(questions: Question[], answers: Answers) {
  return questions.length - answeredItems(questions, answers).length;
}