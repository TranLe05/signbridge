import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  BookOpen,
  GraduationCap,
  Hand,
  Layers3,
  Plus,
  Search,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { errorCode, errorText } from "../../classroom/classroom.api";
import { useApp } from "../../classroom/classroom.app-context";
import { useDemoNavigation } from "../../classroom/classroom.navigation";
import { useResource } from "../../classroom/classroom.resource";
import { Button, RouteLink } from "../../../components/b2b-ui/Button";
import { Field, SearchInput } from "../../../components/b2b-ui/Form";
import { Modal } from "../../../components/b2b-ui/Modal";
import { Card, EmptyState, IconBox, ResourceView, StatusBanner } from "../../../components/b2b-ui/Surface";
import { useCompany } from "../teacher.context";
import type { ClassSummary } from "../../classroom/classroom.types";
import { normalize, validateClassForm } from "./utils";
import "./TeacherClasses.css";

export function TeacherClasses() {
  const { organizationId } = useCompany();
  const resource = useResource((api) => api.listClasses(organizationId), organizationId);
  const [creating, setCreating] = useState(false);
  return (
      <div className="stack teacher-dashboard">
        <section className="teacher-hero">
          <div className="hero-content">
            <div className="hero-tag">
              <Sparkles size={14} aria-hidden="true" /> KHÔNG GIAN GIẢNG DẠY
            </div>
            <h1>Lớp học của tôi</h1>
            <p>
              Quản lý lớp, ghi danh học viên và giao bài ngôn ngữ ký hiệu Việt Nam, tất cả ở một nơi.
            </p>
            <Button variant="primary" large onClick={() => setCreating(true)}>
              <Plus size={18} aria-hidden="true" />
              Tạo lớp
            </Button>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="hero-orbit hero-orbit-outer" />
            <div className="hero-orbit hero-orbit-inner" />
            <div className="hero-art-main">
              <Hand size={69} strokeWidth={1.45} />
            </div>
            <div className="hero-art-mini hero-art-book">
              <BookOpen size={23} strokeWidth={1.7} />
            </div>
            <div className="hero-art-mini hero-art-people">
              <UsersRound size={21} strokeWidth={1.7} />
            </div>
            <Sparkles className="hero-art-sparkle" size={25} strokeWidth={1.55} />
            <i className="hero-dot hero-dot-one" />
            <i className="hero-dot hero-dot-two" />
          </div>
        </section>
        <ResourceView resource={resource}>
          {(classes) => <ClassCollection classes={classes} create={() => setCreating(true)} />}
        </ResourceView>
        {creating && <CreateClassDialog onClose={() => setCreating(false)} />}
      </div>
  );
}
function ClassCollection({ classes, create }: { classes: ClassSummary[]; create: () => void }) {
  const [search, setSearch] = useState("");
  const visible = classes.filter((c) => normalize(c.name).includes(normalize(search)));
  const metrics = [
    { icon: Layers3, value: classes.length, label: "Lớp đang dạy", tone: "mint" },
    {
      icon: UsersRound,
      value: classes.reduce((n, c) => n + c.learnerCount, 0),
      label: "Lượt ghi danh",
      tone: "blue",
    },
    {
      icon: BookOpen,
      value: classes.reduce((n, c) => n + c.completedCount, 0),
      label: "Lượt hoàn thành",
      tone: "violet",
    },
  ];
  return (
      <>
        <div className="metrics" aria-label="Tổng quan giảng dạy">
          {metrics.map(({ icon, value, label, tone }) => (
              <Card className="metric" key={label}>
                <IconBox icon={icon} tone={tone} />
                <div>
                  <strong>{value}</strong>
                  <p>{label}</p>
                </div>
              </Card>
          ))}
        </div>
        <section className="class-collection" aria-labelledby="class-list-title">
          <div className="section-heading">
            <div>
              <h2 id="class-list-title">Danh sách lớp</h2>
              <p>Tìm và mở lớp để quản lý học viên, bài tập.</p>
            </div>
          </div>
          <div className="class-toolbar">
            <SearchInput
                label="Tìm kiếm lớp học…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {visible.length ? (
              <div className="class-grid">
                {visible.map((info, i) => (
                    <Card className="class-card" key={info.classId}>
                      <div className="class-card-body">
                        <div className="class-card-top">
                          <IconBox icon={GraduationCap} tone={i % 2 ? "blue" : "mint"} />
                        </div>
                        <h3>{info.name}</h3>
                        <div className="meta">
                    <span>
                      <UsersRound size={16} aria-hidden="true" />
                      Sĩ số: {info.learnerCount}
                    </span>
                          <span>
                      <BookOpen size={16} aria-hidden="true" />
                      Đã hoàn thành {info.completedCount}/{info.assignedCount}
                    </span>
                        </div>
                      </div>
                      <RouteLink to={`/teacher/classes/${info.classId}`} className="class-card-footer">
                        Xem lớp <span className="sr-only">{info.name}</span>
                        <ArrowRight size={18} aria-hidden="true" />
                      </RouteLink>
                    </Card>
                ))}
              </div>
          ) : classes.length ? (
              <EmptyState
                  icon={Search}
                  title="Không tìm thấy lớp phù hợp"
                  text="Hãy thử tìm lớp bằng từ khóa khác."
              />
          ) : (
              <EmptyState
                  icon={GraduationCap}
                  title="Bạn chưa có lớp nào"
                  text="Tạo lớp để bắt đầu thêm học viên và giao bài tập."
                  action={
                    <Button variant="primary" onClick={create}>
                      <Plus size={18} aria-hidden="true" />
                      Tạo lớp đầu tiên
                    </Button>
                  }
              />
          )}
        </section>
      </>
  );
}
function CreateClassDialog({ onClose }: { onClose: () => void }) {
  const { api, toast, report } = useApp(),
      { organizationId } = useCompany(),
      { go } = useDemoNavigation();
  const [name, setName] = useState(""),
      [inline, setInline] = useState<string>(),
      [error, setError] = useState<string>(),
      [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const validation = validateClassForm(name);
    setInline(validation);
    setError(undefined);
    if (validation) return;
    setBusy(true);
    try {
      const result = await api.createClass(organizationId, { name: name.trim() });
      onClose();
      toast("Đã tạo lớp");
      go(`/teacher/classes/${result.classId}/learners`);
    } catch (e) {
      report(e);
      if (errorCode(e) === "VALIDATION_ERROR") setInline(errorText(e));
      else setError(errorText(e));
      setBusy(false);
    }
  }
  return (
      <Modal
          title="Tạo lớp"
          description="Nhập tên để tạo lớp học mới."
          onClose={() => {
            if (!busy) onClose();
          }}
      >
        <form className="compact-stack" noValidate onSubmit={submit}>
          {error && <StatusBanner tone="error">{error}</StatusBanner>}
          <Field label="Tên lớp" error={inline}>
            <input
                autoFocus
                required
                value={name}
                placeholder="Ví dụ: Ký hiệu cơ bản K12B"
                onChange={(e) => {
                  setName(e.target.value);
                  setInline(undefined);
                }}
            />
          </Field>
          <div className="modal-actions">
            <Button onClick={onClose} disabled={busy}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? "Đang tạo…" : "Tạo lớp"}
            </Button>
          </div>
        </form>
      </Modal>
  );
}
