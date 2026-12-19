import { useState } from "react";
import {
    ArrowLeft,
    BookOpen,
    ChevronRight,
    Plus,
    Target,
    UsersRound,
    ClipboardCheck,
} from "lucide-react";
import { useParams } from "react-router-dom";
import { ApiError } from "../../classroom/classroom.api";
import { useDemoNavigation } from "../../classroom/classroom.navigation";
import { useResource } from "../../classroom/classroom.resource";
import { ActionLink, Button, RouteLink, Segmented } from "../../../components/b2b-ui/Button";
import { Badge, Card, EmptyState, IconBox, ResourceView, StatusBanner, Table } from "../../../components/b2b-ui/Surface";
import { useClass } from "../classes/class-context";
import { useCompany } from "../teacher.context";
import { formatDeadline } from "../../../lib/format";
import type { AssignmentStatus, ClassResult } from "../../classroom/classroom.types";
import { getDeadlineStatus, summarizeResults } from "./utils";
import "./TeacherAssignments.css";

export function TeacherAssignments() {
    const { info, reason } = useClass(),
        { organizationId } = useCompany(),
        { go } = useDemoNavigation();
    const root = `/teacher/classes/${info.classId}`;
    const resource = useResource(
        (api) => api.getClassResults(organizationId, info.classId),
        info.classId,
    );
    function assign(label: string) {
        return reason ? (
            <Button variant="primary" reason={reason}>
                <Plus size={18} aria-hidden="true" />
                {label}
            </Button>
        ) : (
            <ActionLink variant="primary" to={`${root}/assign`}>
                <Plus size={18} aria-hidden="true" />
                {label}
            </ActionLink>
        );
    }
    return (
        <section className="stack">
            <div className="section-heading">
                <div>
                    <h2>Bài tập</h2>
                    <p>Theo dõi các bài đã giao và tiến độ nộp bài.</p>
                </div>
                {assign("Giao bài")}
            </div>
            <ResourceView resource={resource}>
                {(items) =>
                    items.length ? (
                        <Table label="Danh sách bài tập">
                            <thead>
                            <tr>
                                <th scope="col">Bài tập</th>
                                <th scope="col">Trạng thái</th>
                                <th scope="col">Hạn nộp</th>
                                <th scope="col">Tiến độ</th>
                                <th scope="col">Số lần làm</th>
                                <th scope="col">
                                    <span className="sr-only">Xem kết quả</span>
                                </th>
                            </tr>
                            </thead>
                            <tbody>
                            {items.map((item) => {
                                const target = `${root}/assignments/${item.assignmentId}`,
                                    status = getDeadlineStatus(item.dueAt),
                                    summary = summarizeResults(item.learners);
                                return (
                                    <tr
                                        className="assignment-row"
                                        key={item.assignmentId}
                                        onClick={(e) => {
                                            if (!(e.target as HTMLElement).closest("a")) go(target);
                                        }}
                                    >
                                        <td>
                                            <RouteLink to={target}>{item.title}</RouteLink>
                                        </td>
                                        <td>
                                            <Badge
                                                tone={
                                                    status === "Quá hạn"
                                                        ? "warning"
                                                        : status === "Còn hạn"
                                                            ? "success"
                                                            : "neutral"
                                                }
                                            >
                                                {status}
                                            </Badge>
                                        </td>
                                        <td>{formatDeadline(item.dueAt)}</td>
                                        <td>
                                            <div className="assignment-progress">
                          <span>
                            {summary.completedCount}/{summary.learnerCount} đã nộp
                          </span>
                                                <progress
                                                    max={summary.learnerCount || 1}
                                                    value={summary.completedCount}
                                                    aria-label={`Tiến độ: ${item.title}`}
                                                />
                                            </div>
                                        </td>
                                        <td>tối đa {item.maxAttempts} lần</td>
                                        <td>
                                            <ChevronRight size={18} aria-hidden="true" />
                                        </td>
                                    </tr>
                                );
                            })}
                            </tbody>
                        </Table>
                    ) : (
                        <EmptyState
                            icon={BookOpen}
                            title="Chưa có bài nào được giao"
                            action={assign("Giao bài đầu tiên")}
                        />
                    )
                }
            </ResourceView>
        </section>
    );
}
export function TeacherAssignmentResult() {
    const { assignmentId = "" } = useParams(),
        { info, learnerCount } = useClass(),
        { organizationId } = useCompany();
    const resource = useResource(async (api) => {
        const item = (await api.getClassResults(organizationId, info.classId)).find(
            (a) => a.assignmentId === assignmentId,
        );
        if (!item) throw new ApiError("NOT_FOUND");
        return item;
    }, `${info.classId}:${assignmentId}`);
    return (
        <ResourceView resource={resource}>
            {(item) => (
                <ResultBody
                    key={assignmentId}
                    item={item}
                    classId={info.classId}
                    hasLearners={learnerCount > 0}
                />
            )}
        </ResourceView>
    );
}
const statuses: Record<AssignmentStatus, string> = {
    completed: "Đã nộp",
    closed: "Quá hạn, chưa nộp",
    todo: "Chưa làm",
};
function ResultBody({
                        item,
                        classId,
                        hasLearners,
                    }: {
    item: ClassResult;
    classId: string;
    hasLearners: boolean;
}) {
    const [filter, setFilter] = useState<AssignmentStatus | "all">("all");
    const totals = summarizeResults(item.learners),
        visible = item.learners.filter((row) => filter === "all" || row.status === filter);
    return (
        <section className="stack">
            <RouteLink className="back-link" to={`/teacher/classes/${classId}/assignments`}>
                <ArrowLeft size={18} aria-hidden="true" />
                Về danh sách bài tập
            </RouteLink>
            <div className="section-heading">
                <div>
                    <div className="kicker">KẾT QUẢ BÀI TẬP</div>
                    <h2>{item.title}</h2>
                    <p>
                        {formatDeadline(item.dueAt)} · Tối đa {item.maxAttempts} lần
                    </p>
                </div>
            </div>
            <div className="metrics">
                <Card className="metric">
                    <IconBox icon={UsersRound} />
                    <div>
                        <strong>{totals.learnerCount}</strong>
                        <p>Số học viên</p>
                    </div>
                </Card>
                <Card className="metric">
                    <IconBox icon={ClipboardCheck} tone="blue" />
                    <div>
                        <strong>{totals.completedCount}</strong>
                        <p>Đã nộp</p>
                    </div>
                </Card>
                <Card className="metric">
                    <IconBox icon={Target} tone="violet" />
                    <div>
                        <strong>
                            {totals.average === null
                                ? "—"
                                : `${totals.average.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}/${totals.total}`}
                        </strong>
                        <p>Điểm cao nhất trung bình</p>
                    </div>
                </Card>
            </div>
            {!item.learners.length ? (
                <EmptyState
                    icon={UsersRound}
                    title={hasLearners ? "Chưa có học viên nào nộp bài" : "Lớp chưa có học viên"}
                />
            ) : (
                <>
                    <Segmented
                        label="Lọc theo trạng thái"
                        value={filter}
                        options={[
                            { value: "all", label: "Tất cả" },
                            { value: "completed", label: "Đã nộp" },
                            { value: "todo", label: "Chưa làm" },
                            { value: "closed", label: "Quá hạn" },
                        ]}
                        onChange={setFilter}
                    />
                    {!totals.completedCount && <StatusBanner>Chưa có học viên nào nộp bài</StatusBanner>}
                    {visible.length ? (
                        <Table label="Kết quả nộp bài">
                            <thead>
                            <tr>
                                <th scope="col">Học viên</th>
                                <th scope="col">Trạng thái</th>
                                <th scope="col">Điểm cao nhất</th>
                                <th scope="col">Số lần làm</th>
                            </tr>
                            </thead>
                            <tbody>
                            {visible.map((row) => (
                                <tr key={row.memberId}>
                                    <td>
                                        <strong>{row.displayName ?? row.email}</strong>
                                    </td>
                                    <td>
                                        <Badge
                                            tone={
                                                row.status === "completed"
                                                    ? "success"
                                                    : row.status === "closed"
                                                        ? "warning"
                                                        : "neutral"
                                            }
                                        >
                                            {statuses[row.status]}
                                        </Badge>
                                    </td>
                                    <td>{row.bestScore === null ? "—" : `${row.bestScore}/${row.total}`}</td>
                                    <td>
                                        {row.attemptsUsed}/{item.maxAttempts}
                                    </td>
                                </tr>
                            ))}
                            </tbody>
                        </Table>
                    ) : (
                        <EmptyState
                            title={
                                filter === "completed" && !totals.completedCount
                                    ? "Chưa có học viên nào nộp bài"
                                    : "Không có học viên ở trạng thái này"
                            }
                        />
                    )}
                </>
            )}
        </section>
    );
}
