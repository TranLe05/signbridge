import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, LayoutGrid, LogOut, Send } from "lucide-react";
import { useLocation, useParams } from "react-router-dom";
import { ApiError, errorCode, errorText } from "../classroom/classroom.api";
import { errorMessages } from "../classroom/classroom.error-messages";
import { useApp } from "../classroom/classroom.app-context";
import { useDemoNavigation } from "../classroom/classroom.navigation";
import { useResource } from "../classroom/classroom.resource";
import { LEARNER_PLAN_SHEET } from "../../config";
import { ActionLink, Button, Segmented } from "../../components/b2b-ui/Button";
import { BottomSheet } from "../../components/b2b-ui/Modal";
import { Card, EmptyState, ResourceView, StatusBanner } from "../../components/b2b-ui/Surface";
import type { AssignmentDetail, Question } from "../classroom/classroom.types";
import { PlanSheet, StickyActionBar } from "./LearnerPages";
import { resultUrl } from "./learner-pages.routes";
import { answeredItems, countUnanswered, type Answers } from "./utils";
import "./Player.css";

export function LearnerPlayer({ id }: { id?: string }) {
  const { assignmentId } = useParams();
  const resolvedId = id ?? assignmentId ?? "";
  const { state } = useLocation(),
      { planInactive } = useApp();
  const prefetch = (state as { detail?: AssignmentDetail } | null)?.detail;
  const resource = useResource(
      (api) =>
          prefetch?.assignmentId === resolvedId && !planInactive
              ? Promise.resolve(prefetch)
              : api.getMyAssignment(resolvedId),
      resolvedId,
  );
  if (errorCode(resource.error) === "SUBSCRIPTION_INACTIVE")
    return (
        <EmptyState
            title="Chưa thể làm bài"
            text={LEARNER_PLAN_SHEET}
            action={<ActionLink to="/learner">Về lớp của tôi</ActionLink>}
        />
    );
  return (
      <ResourceView resource={resource}>
        {(detail) =>
            !detail.canRetry && planInactive ? (
                <EmptyState
                    title="Chưa thể làm bài"
                    text={LEARNER_PLAN_SHEET}
                    action={<ActionLink to="/learner">Về lớp của tôi</ActionLink>}
                />
            ) : !detail.canRetry ? (
                <BlockedPlayer id={resolvedId} />
            ) : !detail.questions.length ? (
                <EmptyState
                    title="Bài tập chưa có câu hỏi"
                    action={<ActionLink to="/learner">Về lớp của tôi</ActionLink>}
                />
            ) : (
                <PlayerBody key={`${resolvedId}:${detail.attemptsUsed}`} detail={detail} />
            )
        }
      </ResourceView>
  );
}

function BlockedPlayer({ id }: { id: string }) {
  const resource = useResource(async (api) => {
    const item = (await api.listMyAssignments()).find((a) => a.assignmentId === id);
    if (!item) throw new ApiError("NOT_FOUND");
    return item;
  }, id);
  return (
      <ResourceView resource={resource}>
        {(item) => (
            <EmptyState
                title={item.attemptsUsed >= item.maxAttempts ? "Hết lượt làm" : "Đã quá hạn"}
                action={
                  <ActionLink
                      to={
                        item.attemptsUsed
                            ? resultUrl(id)
                            : `/learner/classes/${item.classId}/assignments/${id}`
                      }
                  >
                    {item.attemptsUsed ? "Xem kết quả" : "Về bài tập"}
                  </ActionLink>
                }
            />
        )}
      </ResourceView>
  );
}

function readAnswers(key: string, memberId: string): Answers | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as {
      memberId: string;
      answers: Answers;
    } | null;
    return saved?.memberId === memberId ? saved.answers : undefined;
  } catch {
    return undefined;
  }
}

function storeAnswers(key: string, memberId: string, answers?: Answers) {
  try {
    if (answers) localStorage.setItem(key, JSON.stringify({ memberId, answers }));
    else if (readAnswers(key, memberId)) localStorage.removeItem(key);
  } catch {
    /* Storage unavailable */
  }
}

type Sheet = "questions" | "exit" | "submit" | "plan";

function PlayerBody({ detail }: { detail: AssignmentDetail }) {
  const { api, user, toast, report, planInactive } = useApp(),
      { go } = useDemoNavigation();
  const { assignmentId: id, questions, attemptsUsed, maxAttempts } = detail,
      attemptNo = attemptsUsed + 1,
      memberId = user?.memberId ?? "";
  const key = `signbridge:answers:${id}:${attemptNo}`;
  const [answers, setAnswers] = useState(() => readAnswers(key, memberId) ?? {}),
      [step, setStep] = useState(0),
      [sheet, setSheet] = useState<Sheet>(),
      [failure, setFailure] = useState<unknown>(),
      [busy, setBusy] = useState(false);
  const sending = useRef(false),
      conflict = useRef(false),
      questionHeading = useRef<HTMLHeadingElement>(null);

  const total = questions.length,
      remaining = countUnanswered(questions, answers),
      last = step === total - 1,
      current = questions[step];

  const exitTarget = useResource(async (api) => {
    const item = (await api.listMyAssignments()).find((a) => a.assignmentId === id);
    return item ? `/learner/classes/${item.classId}/assignments/${id}` : "/learner";
  }, id);

  useEffect(() => {
    report(exitTarget.error);
  }, [exitTarget.error, report]);

  function changeStep(index: number) {
    setStep(index);
    setSheet(undefined);
    requestAnimationFrame(() => questionHeading.current?.focus());
  }

  function close() {
    if (sending.current) return;
    setSheet(undefined);
  }

  function exit() {
    if (sending.current) return;
    go(exitTarget.data ?? "/learner", true);
  }

  async function submit() {
    if (sending.current || remaining || planInactive) return;
    sending.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      if (!conflict.current) {
        try {
          const submission = await api.submitAssignment(id, {
            attemptNo,
            answers: answeredItems(questions, answers),
          });
          storeAnswers(key, memberId);
          go(resultUrl(id), true, { submission, assignmentId: id });
          return;
        } catch (e) {
          if (errorCode(e) !== "CONFLICT") throw e;
          conflict.current = true;
        }
      }
      await api.getMyAssignment(id);
      storeAnswers(key, memberId);
      toast(errorMessages.CONFLICT);
      go(resultUrl(id), true);
    } catch (e) {
      const code = errorCode(e);
      if (code === "SUBSCRIPTION_INACTIVE") setSheet("plan");
      else setFailure(e);
      report(e);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const code = errorCode(failure);
  const limit = failure instanceof ApiError ? failure.details : {};
  const submitMessage =
      code === "ATTEMPT_LIMIT_REACHED"
          ? `${errorMessages.ATTEMPT_LIMIT_REACHED} (${limit.attemptsUsed ?? maxAttempts}/${limit.maxAttempts ?? maxAttempts})`
          : code === "ASSIGNMENT_CLOSED"
              ? errorMessages.ASSIGNMENT_CLOSED
              : code === "VALIDATION_ERROR"
                  ? "Vui lòng trả lời đủ tất cả câu hỏi"
                  : code
                      ? errorText(failure)
                      : "Không gửi được bài. Câu trả lời vẫn được giữ.";

  return (
      <div className="stack player">
        <Card className="player-progress">
          <div>
            <Button className="icon-button" aria-label="Thoát bài" onClick={() => setSheet("exit")}>
              <LogOut size={18} aria-hidden="true" />
            </Button>
            <div className="player-progress-title">
              <strong>
                Câu {step + 1}/{total}
              </strong>
              <small>
                Đã trả lời {total - remaining}/{total} câu
              </small>
            </div>
            <Button
                className="icon-button"
                aria-label="Danh sách câu hỏi"
                onClick={() => setSheet("questions")}
            >
              <LayoutGrid size={18} aria-hidden="true" />
            </Button>
          </div>
          <progress aria-label="Tiến độ bài tập" max={total} value={total - remaining} />
        </Card>
        <Card className="stack player-step">
          <h1 ref={questionHeading} tabIndex={-1}>
            Ký hiệu này có nghĩa là gì?
          </h1>
          <QuestionMedia key={current.itemId} question={current} />
          <fieldset className="quiz-options">
            <legend className="sr-only">Chọn một đáp án cho câu {step + 1}</legend>
            {current.options.map((option) => (
                <label className="check-row quiz-option" key={option.signId}>
                  <input
                      type="radio"
                      name={current.itemId}
                      checked={answers[current.itemId] === option.signId}
                      onChange={() => {
                        const next = { ...answers, [current.itemId]: option.signId };
                        setAnswers(next);
                        storeAnswers(key, memberId, next);
                      }}
                  />
                  <span>{option.word}</span>
                </label>
            ))}
          </fieldset>
        </Card>
        <StickyActionBar>
          <Button large disabled={step === 0} onClick={() => changeStep(step - 1)}>
            <ArrowLeft size={18} aria-hidden="true" />
            Trước
          </Button>
          {last ? (
              <Button
                  large
                  variant="primary"
                  disabled={remaining > 0}
                  reason={planInactive ? LEARNER_PLAN_SHEET : undefined}
                  onClick={() => {
                    setFailure(undefined);
                    setSheet("submit");
                  }}
              >
                Nộp bài
                <Send size={18} aria-hidden="true" />
              </Button>
          ) : (
              <Button large variant="primary" onClick={() => changeStep(step + 1)}>
                Tiếp
                <ArrowRight size={18} aria-hidden="true" />
              </Button>
          )}
        </StickyActionBar>
        {sheet === "questions" && (
            <BottomSheet
                title="Danh sách câu hỏi"
                description={`Đã trả lời ${total - remaining}/${total} câu. Các câu chưa trả lời được đánh dấu.`}
                onClose={close}
            >
              <div className="question-grid">
                {questions.map((q, i) => {
                  const done = countUnanswered([q], answers) === 0;
                  return (
                      <Button
                          key={q.itemId}
                          variant={done ? "primary" : "secondary"}
                          aria-label={`Câu ${i + 1}, ${done ? "đã trả lời" : "chưa trả lời"}`}
                          aria-current={step === i ? "step" : undefined}
                          onClick={() => changeStep(i)}
                      >
                        {i + 1}
                      </Button>
                  );
                })}
              </div>
            </BottomSheet>
        )}
        {sheet === "exit" && (
            <BottomSheet
                title="Thoát bài?"
                description="Bài chưa nộp nên chưa tính lượt làm. Các câu đã chọn được giữ tạm trên máy."
                onClose={close}
            >
              <div className="modal-actions">
                <Button disabled={busy} onClick={close}>
                  Tiếp tục làm bài
                </Button>
                <Button variant="primary" disabled={busy} onClick={exit}>
                  Thoát bài
                </Button>
              </div>
            </BottomSheet>
        )}
        {sheet === "submit" && (
            <BottomSheet
                title="Nộp bài?"
                description={`Bạn đã trả lời đủ ${total}/${total} câu.`}
                onClose={close}
            >
              {!!failure && (
                  <StatusBanner
                      tone="error"
                      action={
                        !code ? (
                            <Button disabled={busy} onClick={() => void submit()}>
                              Thử lại
                            </Button>
                        ) : undefined
                      }
                  >
                    {submitMessage}
                  </StatusBanner>
              )}
              <div className="modal-actions">
                <Button disabled={busy} onClick={close}>
                  Kiểm tra lại
                </Button>
                <Button
                    variant="primary"
                    disabled={
                        busy ||
                        remaining > 0 ||
                        code === "ATTEMPT_LIMIT_REACHED" ||
                        code === "ASSIGNMENT_CLOSED"
                    }
                    onClick={() => void submit()}
                >
                  {busy ? "Đang nộp…" : "Nộp bài"}
                </Button>
              </div>
            </BottomSheet>
        )}
        {sheet === "plan" && <PlanSheet close={close} />}
      </div>
  );
}

function QuestionMedia({ question }: { question: Question }) {
  const [mode, setMode] = useState<"video" | "motion">(question.videoUrl ? "video" : "motion"),
      [failure, setFailure] = useState(false);
  const url = mode === "video" ? question.videoUrl : question.motionUrl;
  return (
      <div className="compact-stack">
        {question.videoUrl && question.motionUrl && (
            <Segmented
                label="Định dạng ký hiệu"
                value={mode}
                options={[
                  { value: "video", label: "Video" },
                  { value: "motion", label: "Chuyển động" },
                ]}
                onChange={(next) => {
                  setFailure(false);
                  setMode(next);
                }}
            />
        )}
        {url && !failure ? (
            <video
                className="question-video"
                key={url}
                src={url}
                controls
                playsInline
                muted
                preload="metadata"
                onError={() => setFailure(true)}
                aria-label={mode === "video" ? "Video ký hiệu" : "Chuyển động ký hiệu"}
            />
        ) : (
            <div className="question-video video-unavailable">Không thể phát nội dung ký hiệu.</div>
        )}
        {url?.includes("/demo-media/") && (
            <small className="muted">Nội dung mô phỏng, không phải video dạy ký hiệu.</small>
        )}
      </div>
  );
}