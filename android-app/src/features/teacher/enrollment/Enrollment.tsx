import { useRef, useState } from "react";
import { Mail, MoreHorizontal, Trash2, UserPlus, UsersRound } from "lucide-react";
import { errorCode, errorText } from "../../classroom/classroom.api";
import { useApp } from "../../classroom/classroom.app-context";
import { useResource } from "../../classroom/classroom.resource";
import { ADMIN_CONTACT_LINK } from "../../../config";
import { Button } from "../../../components/b2b-ui/Button";
import { SearchInput } from "../../../components/b2b-ui/Form";
import { ConfirmDialog, SidePanel } from "../../../components/b2b-ui/Modal";
import { Badge, EmptyState, ResourceView, StatusBanner, Table } from "../../../components/b2b-ui/Surface";
import { useCompany } from "../teacher.context";
import { initials } from "../../../lib/format";
import type { Enrollment as EnrollmentRow } from "../../classroom/classroom.types";
import { enrollmentError, enrollSequentially, filterMembers, memberStatusLabel } from "./utils";
import "./Enrollment.css";

export function Enrollment({
                             classId,
                             onChange,
                           }: {
  classId: string;
  onChange: (n: number) => void;
}) {
  const { organizationId } = useCompany(),
      resource = useResource((api) => api.listEnrollments(organizationId, classId), classId);
  return (
      <ResourceView resource={resource}>
        {(rows) => <Roster initial={rows} classId={classId} onChange={onChange} />}
      </ResourceView>
  );
}
function Roster({
                  initial,
                  classId,
                  onChange,
                }: {
  initial: EnrollmentRow[];
  classId: string;
  onChange: (n: number) => void;
}) {
  const { api, report, toast } = useApp(),
      { organizationId } = useCompany();
  const [rows, setRows] = useState(initial),
      [panel, setPanel] = useState(false),
      [removing, setRemoving] = useState<EnrollmentRow>(),
      [error, setError] = useState<string>(),
      [busy, setBusy] = useState(false);
  const section = useRef<HTMLElement>(null);
  const focusAdd = () =>
      requestAnimationFrame(() =>
          section.current?.querySelector<HTMLButtonElement>("[data-add-learner]")?.focus(),
      );
  async function remove() {
    if (!removing || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.deleteEnrollment(organizationId, classId, removing.memberId);
      setRows((old) => old.filter((m) => m.memberId !== removing.memberId));
      setRemoving(undefined);
      onChange(-1);
      toast("Đã gỡ học viên khỏi lớp");
      focusAdd();
    } catch (e) {
      report(e);
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const add = (
      <Button data-add-learner variant="primary" onClick={() => setPanel(true)}>
        <UserPlus size={18} aria-hidden="true" />
        Thêm học viên
      </Button>
  );
  return (
      <section ref={section} className="stack" aria-labelledby="roster-title">
        <div className="section-heading">
          <div>
            <h2 id="roster-title">Học viên</h2>
            <p>Quản lý danh sách học viên được xếp vào lớp.</p>
          </div>
          {rows.length > 0 && add}
        </div>
        {rows.length ? (
            <Table label="Danh sách học viên">
              <thead>
              <tr>
                <th scope="col">Họ tên</th>
                <th scope="col">Email</th>
                <th scope="col">Trạng thái tài khoản</th>
                <th scope="col">
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
              </thead>
              <tbody>
              {rows.map((row) => (
                  <tr key={row.memberId}>
                    <td>
                  <span className="row-icon">
                    <span className="avatar">{initials(row.displayName ?? row.email)}</span>
                    <strong>{row.displayName ?? row.email}</strong>
                  </span>
                    </td>
                    <td>{row.email}</td>
                    <td>
                      <Badge
                          tone={
                            row.status === "active"
                                ? "success"
                                : row.status === "invited"
                                    ? "mint"
                                    : "neutral"
                          }
                      >
                        {memberStatusLabel[row.status]}
                      </Badge>
                    </td>
                    <td className="roster-action">
                      <details
                          className="roster-menu"
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              e.currentTarget.open = false;
                              e.currentTarget.querySelector("summary")?.focus();
                            }
                          }}
                      >
                        <summary aria-label={`Thao tác cho ${row.displayName ?? row.email}`}>
                          <MoreHorizontal size={18} />
                        </summary>
                        <Button
                            variant="quiet"
                            onClick={() => {
                              setError(undefined);
                              setRemoving(row);
                            }}
                        >
                          <Trash2 size={18} aria-hidden="true" />
                          Gỡ khỏi lớp
                        </Button>
                      </details>
                    </td>
                  </tr>
              ))}
              </tbody>
            </Table>
        ) : (
            <EmptyState
                title="Lớp chưa có học viên"
                text="Thêm học viên từ danh sách thành viên của công ty."
                icon={UsersRound}
                action={add}
            />
        )}
        {panel && (
            <AddLearnerPanel
                classId={classId}
                enrolled={rows}
                onClose={() => setPanel(false)}
                onAdded={(added, done) => {
                  setRows((old) => [...old, ...added]);
                  onChange(added.length);
                  if (done) {
                    setPanel(false);
                    if (!rows.length) focusAdd();
                  }
                }}
            />
        )}
        {removing && (
            <ConfirmDialog
                title="Gỡ học viên khỏi lớp?"
                description={`${removing.displayName ?? removing.email} sẽ không còn có thể mở lớp hoặc làm bài tập của lớp.`}
                danger
                busy={busy}
                onClose={() => setRemoving(undefined)}
                onConfirm={() => void remove()}
                confirmLabel="Gỡ khỏi lớp"
            >
              {error && <StatusBanner tone="error">{error}</StatusBanner>}
            </ConfirmDialog>
        )}
      </section>
  );
}
function AddLearnerPanel({
                           classId,
                           enrolled,
                           onClose,
                           onAdded,
                         }: {
  classId: string;
  enrolled: EnrollmentRow[];
  onClose: () => void;
  onAdded: (rows: EnrollmentRow[], done: boolean) => void;
}) {
  const { api, report, toast } = useApp(),
      { organizationId } = useCompany();
  const resource = useResource(
      (client) => client.listMembers(organizationId, { role: "learner", status: "active" }),
      organizationId,
  );
  const [search, setSearch] = useState(""),
      [chosen, setChosen] = useState<string[]>([]),
      [failed, setFailed] = useState<Awaited<ReturnType<typeof enrollSequentially>>["failed"]>([]),
      [busy, setBusy] = useState(false);
  const disabled = new Set([
    ...enrolled.map((m) => m.memberId),
    ...failed
        .filter((f) => errorCode(f.error) === "ALREADY_ENROLLED")
        .map((f) => f.member.memberId),
  ]);
  async function add() {
    if (busy || !chosen.length) return;
    setBusy(true);
    const selection = chosen.flatMap((id) => resource.data?.filter((m) => m.memberId === id) ?? []);
    const outcome = await enrollSequentially(selection, (memberId) =>
        api.addEnrollment(organizationId, classId, { memberId }),
    );
    outcome.failed.forEach((f) => report(f.error));
    setFailed(outcome.failed);
    setChosen(outcome.failed.filter((f) => !errorCode(f.error)).map((f) => f.member.memberId));
    setBusy(false);
    if (outcome.added.length || !outcome.failed.length)
      onAdded(outcome.added, !outcome.failed.length);
    if (!outcome.failed.length) toast(`Đã thêm ${outcome.added.length} học viên vào lớp`);
  }
  return (
      <SidePanel
          title="Thêm học viên"
          description="Chọn học viên đang hoạt động từ danh sách của công ty."
          onClose={() => {
            if (!busy) onClose();
          }}
      >
        <div className="panel-main">
          <div className="compact-stack">
            <SearchInput
                autoFocus
                label="Tìm theo tên hoặc email…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
            />
            {failed.length > 0 && (
                <StatusBanner tone="error">
                  <strong>Một số học viên chưa được thêm</strong>
                  <ul>
                    {failed.map(({ member, error }) => (
                        <li key={member.memberId}>
                          {member.displayName ?? member.email}: {enrollmentError(error)}
                        </li>
                    ))}
                  </ul>
                </StatusBanner>
            )}
            <ResourceView resource={resource}>
              {(members) => {
                const visible = filterMembers(members, search);
                return visible.length ? (
                    <div className="checklist">
                      {visible.map((member) => (
                          <label className="check-row" key={member.memberId}>
                            <input
                                type="checkbox"
                                disabled={busy || disabled.has(member.memberId)}
                                checked={chosen.includes(member.memberId)}
                                onChange={(e) =>
                                    setChosen((ids) =>
                                        e.target.checked
                                            ? [...ids, member.memberId]
                                            : ids.filter((id) => id !== member.memberId),
                                    )
                                }
                            />
                            <span>
                        <strong>{member.displayName ?? member.email}</strong>
                        <small>{member.email}</small>
                      </span>
                            {disabled.has(member.memberId) && <Badge>Đã trong lớp</Badge>}
                          </label>
                      ))}
                    </div>
                ) : (
                    <EmptyState
                        title="Không tìm thấy học viên."
                        text="Chưa có tên trong danh sách công ty? Nhờ quản trị công ty thêm học viên bằng email trước."
                        icon={UsersRound}
                        action={
                          <a className="button button-secondary" href={ADMIN_CONTACT_LINK}>
                            <Mail size={18} aria-hidden="true" />
                            Liên hệ quản trị công ty
                          </a>
                        }
                    />
                );
              }}
            </ResourceView>
          </div>
        </div>
        <div className="panel-footer">
          <Button
              variant="primary"
              wide
              large
              disabled={!chosen.length || busy || !resource.data}
              onClick={() => void add()}
          >
            Thêm vào lớp ({chosen.length})
          </Button>
        </div>
      </SidePanel>
  );
}