import { useRef, useState, type ReactNode } from "react";
import {
    ArrowLeft,
    ArrowRight,
    BookOpen,
    CalendarDays,
    ChevronRight,
    Clock3,
    GraduationCap,
    ListChecks,
    Target,
    Trophy,
    UserRound,
} from "lucide-react";
import { useLocation, useParams } from "react-router-dom";
import { ApiError, errorCode, errorText } from "../classroom/classroom.api";
import { accountMessages } from "../classroom/classroom.error-messages";
import { useApp } from "../classroom/classroom.app-context";
import { useDemoNavigation } from "../classroom/classroom.navigation";
import { useResource } from "../classroom/classroom.resource";
import { playUrl, resultUrl } from "./learner-pages.routes";
import { LEARNER_PLAN_SHEET } from "../../config";
import { ActionLink, Button, RouteLink, Segmented } from "../../components/b2b-ui/Button";
import { BottomSheet } from "../../components/b2b-ui/Modal";
import { Badge, Card, EmptyState, IconBox, ResourceView, StatusBanner } from "../../components/b2b-ui/Surface";
import { formatDate, formatDeadline, teacherName } from "../../lib/format";
import type {
    AssignmentDetail,
    AssignmentStatus,
    LearnerAssignment,
    LearnerClass,
    Submission,
} from "../classroom/classroom.types";
import { getAssignmentAction, scoreLabel } from "./utils";
import "./LearnerPages.css";

const classUrl = (id: string) => `/learner/classes/${id}`;
const assignmentUrl = (item: LearnerAssignment) =>
    `${classUrl(item.classId)}/assignments/${item.assignmentId}`;
const statusLabels: Record<AssignmentStatus, string> = {
    todo: "Cần làm",
    completed: "Đã xong",
    closed: "Quá hạn",
};
function Back({ to, children }: { to: string; children: string }) {
    return (
        <RouteLink className="back-link" to={to}>
            <ArrowLeft size={18} aria-hidden="true" />
            {children}
        </RouteLink>
    );
}
export function StickyActionBar({ children }: { children: ReactNode }) {
    return (
        <div className="sticky-action-bar">
            <div>{children}</div>
        </div>
    );
}
export function PlanSheet({ close }: { close: () => void }) {
    return (
        <BottomSheet title="Chưa thể làm bài" description={LEARNER_PLAN_SHEET} onClose={close}>
            <Button variant="primary" wide large onClick={close}>
                Đã hiểu
            </Button>
        </BottomSheet>
    );
}
export function LearnerHome() {
    const { user } = useApp(),
        resource = useResource((api) => api.listMyClasses());
    return (
        <>
            <div className="learner-hero">
                <div className="kicker">KHÔNG GIAN HỌC TẬP</div>
                <h1>Lớp của tôi</h1>
                <p>Xin chào, {user?.displayName ?? user?.email}. Cùng luyện tập ngôn ngữ ký hiệu!</p>
                <GraduationCap
                    className="learner-hero-icon"
                    size={78}
                    strokeWidth={1.15}
                    aria-hidden="true"
                />
            </div>
            <ResourceView resource={resource}>
                {(items) =>
                    !items.length ? (
                        <EmptyState
                            icon={GraduationCap}
                            title="Bạn chưa được xếp vào lớp nào."
                            text="Hãy liên hệ giáo viên hoặc quản trị công ty."
                        />
                    ) : (
                        <section className="compact-stack">
                            <h2>Danh sách lớp</h2>
                            {items.map((item) => (
                                <RouteLink className="learner-row" key={item.classId} to={classUrl(item.classId)}>
                                    <IconBox icon={BookOpen} />
                                    <span className="learner-row-text">
                    <strong>{item.name}</strong>
                    <small>{teacherName(item.teacher)}</small>
                  </span>
                                    <Badge tone="mint">{item.assignmentCount} bài</Badge>
                                    <ChevronRight size={18} aria-hidden="true" />
                                </RouteLink>
                            ))}
                        </section>
                    )
                }
            </ResourceView>
        </>
    );
}
export function LearnerClassPage({ classId }: { classId?: string }) {
    const { classId: routeClassId } = useParams();
    const resolvedClassId = classId ?? routeClassId ?? "";
    const resource = useResource(async (api) => {
        const [classes, items] = await Promise.all([
            api.listMyClasses(),
            api.listMyAssignments(resolvedClassId),
        ]);
        const info = classes.find((c) => c.classId === resolvedClassId);
        if (!info) throw new ApiError("NOT_FOUND");
        return { info, items };
    }, resolvedClassId);
    return (
        <>
            <Back to="/learner">Lớp của tôi</Back>
            <ResourceView resource={resource} notFound={accountMessages.enrollment}>
                {(data) => <ClassBody key={resolvedClassId} {...data} />}
            </ResourceView>
        </>
    );
}

function ClassBody({ info, items }: { info: LearnerClass; items: LearnerAssignment[] }) {
    const [tab, setTab] = useState<AssignmentStatus>("todo"),
        visible = items.filter((a) => a.status === tab);
    return (
        <>
            <Card className="learner-head">
                <IconBox icon={GraduationCap} />
                <div>
                    <h1>{info.name}</h1>
                    <span className="row-icon muted">
            <UserRound size={16} aria-hidden="true" />
                        {teacherName(info.teacher)}
          </span>
                </div>
            </Card>
            <Segmented
                label="Trạng thái bài tập"
                value={tab}
                options={(Object.keys(statusLabels) as AssignmentStatus[]).map((value) => ({
                    value,
                    label: statusLabels[value],
                }))}
                onChange={setTab}
            />
            {!items.length ? (
                <EmptyState title="Chưa có bài" />
            ) : visible.length ? (
                <div className="compact-stack">
                    {visible.map((item) => (
                        <RouteLink className="learner-row" to={assignmentUrl(item)} key={item.assignmentId}>
                            <IconBox icon={ListChecks} />
                            <span className="learner-row-text">
                <strong>{item.title}</strong>
                <small>
                  {formatDeadline(item.dueAt)} · {item.attemptsUsed}/{item.maxAttempts} lần
                </small>
              </span>
                            {item.bestScore !== null && (
                                <Badge tone="success">Điểm cao nhất: {item.bestScore}</Badge>
                            )}
                            <ChevronRight size={18} aria-hidden="true" />
                        </RouteLink>
                    ))}
                </div>
            ) : (
                <EmptyState
                    title={
                        tab === "todo"
                            ? "Không có bài cần làm"
                            : tab === "completed"
                                ? "Chưa có bài nào hoàn thành"
                                : "Không có bài quá hạn"
                    }
                />
            )}
        </>
    );
}

export function LearnerAssignmentPage({ classId, id }: { classId?: string; id?: string }) {
    const params = useParams();
    const resolvedClassId = classId ?? params.classId ?? "";
    const resolvedId = id ?? params.assignmentId ?? "";
    const resource = useResource(async (api) => {
        const item = (await api.listMyAssignments(resolvedClassId)).find((a) => a.assignmentId === resolvedId);
        if (!item) throw new ApiError("NOT_FOUND");
        const detail = item.status === "completed" ? await api.getMyAssignment(resolvedId) : undefined;
        return { item, detail };
    }, `${resolvedClassId}:${resolvedId}`);
    return (
        <ResourceView resource={resource}>
            {(data) => <AssignmentBody key={resolvedId} {...data} />}
        </ResourceView>
    );
}

function AssignmentBody({ item, detail }: { item: LearnerAssignment; detail?: AssignmentDetail }) {
    const { api, report, planInactive } = useApp(),
        { go } = useDemoNavigation(),
        [sheet, setSheet] = useState(false),
        [error, setError] = useState<string>(),
        [busy, setBusy] = useState(false),
        loading = useRef(false);
    const action = getAssignmentAction(item, !!detail?.canRetry && !planInactive);
    async function start() {
        if (loading.current || action.disabled) return;
        loading.current = true;
        setBusy(true);
        setError(undefined);
        try {
            const attempt =
                item.status === "todo" ? await api.getMyAssignment(item.assignmentId) : detail;
            if (attempt?.canRetry && !planInactive)
                go(playUrl(item.assignmentId), false, { detail: attempt });
            else if (planInactive) setSheet(true);
            else setError("Bài đã quá hạn nộp hoặc hết lượt làm.");
        } catch (e) {
            report(e);
            if (errorCode(e) === "SUBSCRIPTION_INACTIVE") setSheet(true);
            else setError(errorText(e));
        } finally {
            loading.current = false;
            setBusy(false);
        }
    }
    return (
        <>
            <Back to={classUrl(item.classId)}>Về lớp</Back>
            <Card className="stack assignment-overview">
                <div className="inline-actions">
                    <IconBox icon={BookOpen} />
                    <Badge tone={item.status === "closed" ? "warning" : "mint"}>
                        {statusLabels[item.status]}
                    </Badge>
                </div>
                <div>
                    <div className="kicker">BÀI TẬP</div>
                    <h1>{item.title}</h1>
                </div>
                <dl className="learner-facts">
                    <div>
                        <dt>
                            <CalendarDays size={17} aria-hidden="true" />
                            Hạn nộp
                        </dt>
                        <dd>{formatDeadline(item.dueAt)}</dd>
                    </div>
                    <div>
                        <dt>
                            <Clock3 size={17} aria-hidden="true" />
                            Lượt còn lại
                        </dt>
                        <dd>
                            {Math.max(0, item.maxAttempts - item.attemptsUsed)}/{item.maxAttempts} lượt
                        </dd>
                    </div>
                    {item.status === "completed" && (
                        <div>
                            <dt>
                                <Target size={17} aria-hidden="true" />
                                Điểm cao nhất
                            </dt>
                            <dd>{scoreLabel(item.bestScore, detail?.questions.length ?? 0)}</dd>
                        </div>
                    )}
                </dl>
            </Card>
            {error && (
                <StatusBanner
                    tone="error"
                    action={
                        <Button onClick={() => void start()} disabled={busy}>
                            Thử lại
                        </Button>
                    }
                >
                    {error}
                </StatusBanner>
            )}
            <StickyActionBar>
                <Button
                    variant="primary"
                    large
                    wide
                    disabled={action.disabled || busy}
                    reason={action.reason}
                    onClick={() => void start()}
                >
                    {busy ? "Đang mở bài…" : action.label}
                    {!action.disabled && <ArrowRight size={18} aria-hidden="true" />}
                </Button>
                {item.status === "completed" && (
                    <ActionLink large wide to={resultUrl(item.assignmentId)}>
                        Xem kết quả
                    </ActionLink>
                )}
            </StickyActionBar>
            {sheet && <PlanSheet close={() => setSheet(false)} />}
        </>
    );
}
export function LearnerResultPage({ id }: { id?: string }) {
    const { assignmentId } = useParams();
    const resolvedId = id ?? assignmentId ?? "";
    const { state } = useLocation(),
        { planInactive } = useApp();
    const resource = useResource(async (api) => {
        const [history, items] = await Promise.all([api.listMyResults(), api.listMyAssignments()]);
        const result = history.find((x) => x.assignmentId === resolvedId),
            item = items.find((x) => x.assignmentId === resolvedId);
        if (!item) throw new ApiError("NOT_FOUND");
        return { result, item, detail: result ? await api.getMyAssignment(resolvedId) : undefined };
    }, resolvedId);
    return (
        <ResourceView resource={resource}>
            {({ result, item, detail }) => {
                if (!result)
                    return (
                        <EmptyState
                            icon={Trophy}
                            title="Chưa có kết quả"
                            action={<ActionLink to={assignmentUrl(item)}>Về bài tập</ActionLink>}
                        />
                    );
                const provided = state as { submission?: Submission; assignmentId?: string } | null;
                const submission =
                    provided?.assignmentId === resolvedId &&
                    provided?.submission?.attemptNo === result.attemptsUsed
                        ? provided.submission
                        : undefined;
                return (
                    <>
                        <Back to={classUrl(item.classId)}>Về lớp</Back>
                        <Card className="learner-result-score">
                            <IconBox icon={Trophy} />
                            <div className="kicker">{submission ? "KẾT QUẢ LẦN LÀM" : "KẾT QUẢ BÀI TẬP"}</div>
                            <h1>{item.title}</h1>
                            <strong>{scoreLabel(submission?.score ?? result.bestScore, result.total)}</strong>
                            <p>
                                Điểm cao nhất: <b>{scoreLabel(result.bestScore, result.total)}</b>
                            </p>
                            <p>
                                Còn{" "}
                                {submission?.attemptsLeft ?? Math.max(0, item.maxAttempts - result.attemptsUsed)}{" "}
                                lượt làm
                            </p>
                            <p className="muted">Điểm chính thức là điểm cao nhất của các lần làm</p>
                        </Card>
                        <StickyActionBar>
                            {detail?.canRetry && !planInactive && result.attemptsUsed > 0 && (
                                <ActionLink large wide variant="primary" to={playUrl(resolvedId)}>
                                    Làm lại
                                </ActionLink>
                            )}
                            <ActionLink large wide to={classUrl(item.classId)}>
                                Về lớp
                            </ActionLink>
                        </StickyActionBar>
                    </>
                );
            }}
        </ResourceView>
    );
}
export function LearnerResults() {
    const resource = useResource((api) => api.listMyResults());
    return (
        <>
            <div className="page-heading">
                <div>
                    <div className="kicker">THEO DÕI TIẾN ĐỘ</div>
                    <h1>Lịch sử kết quả</h1>
                    <p>Xem lại điểm cao nhất của các bài đã hoàn thành.</p>
                </div>
            </div>
            <ResourceView resource={resource}>
                {(items) =>
                    items.length ? (
                        <ul className="compact-stack result-list" aria-label="Bài đã hoàn thành">
                            {[...items]
                                .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
                                .map((item) => (
                                    <li key={item.assignmentId}>
                                        <RouteLink className="learner-row" to={resultUrl(item.assignmentId)}>
                                            <IconBox icon={Trophy} />
                                            <span className="learner-row-text">
                        <strong>{item.title}</strong>
                        <small>{item.attemptsUsed} lần làm</small>
                        <small>Hoàn thành lần đầu: {formatDate(item.completedAt)}</small>
                      </span>
                                            <Badge tone="success">{scoreLabel(item.bestScore, item.total)}</Badge>
                                            <ChevronRight size={18} aria-hidden="true" />
                                        </RouteLink>
                                    </li>
                                ))}
                        </ul>
                    ) : (
                        <EmptyState
                            icon={Trophy}
                            title="Bạn chưa làm bài nào"
                            action={<ActionLink to="/learner">Về lớp của tôi</ActionLink>}
                        />
                    )
                }
            </ResourceView>
        </>
    );
}