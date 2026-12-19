import { useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ListChecks, Send } from "lucide-react";
import { ApiError, errorCode, errorText } from "../../classroom/classroom.api";
import { useApp } from "../../classroom/classroom.app-context";
import { useResource } from "../../classroom/classroom.resource";
import { TEACHER_PLAN_MESSAGE } from "../../../config";
import { ActionLink, Button, RouteLink } from "../../../components/b2b-ui/Button";
import { Field, SearchInput } from "../../../components/b2b-ui/Form";
import { Stepper } from "../../../components/b2b-ui/Stepper";
import { Card, EmptyState, IconBox, ResourceView, StatusBanner } from "../../../components/b2b-ui/Surface";
import { normalize } from "../classes/utils";
import { getTeacherClass, useCompany } from "../teacher.context";
import { formatDeadline } from "../../../lib/format";
import type { Category, ClassSummary, CreatedAssignment } from "../../classroom/classroom.types";
import { dueAtToUtc, validateAssignSettings, type AssignForm } from "./utils";
import "./AssignWizard.css";

const labels = ["Chọn chủ đề", "Thông tin bài", "Xem lại và giao"];

export function AssignWizard({ classId }: { classId?: string }) {
  const { classId: routeClassId } = useParams();
  const resolvedClassId = classId ?? routeClassId ?? "";
  const { organizationId } = useCompany();
  const resource = useResource(async (api) => {
    const info = await getTeacherClass(api, organizationId, resolvedClassId);
    return { info, categories: await api.listCategories() };
  }, resolvedClassId);
  return (
      <ResourceView resource={resource}>
        {(data) => <WizardBody key={resolvedClassId} {...data} />}
      </ResourceView>
  );
}

const freshForm = (): AssignForm => ({ title: "", dueAt: "", maxAttempts: 3 });
function WizardBody({ info, categories }: { info: ClassSummary; categories: Category[] }) {
  const { api, planInactive, report } = useApp(),
      { organizationId, subscriptionActive } = useCompany();
  const root = `/teacher/classes/${info.classId}/assignments`,
      reason = planInactive || !subscriptionActive ? TEACHER_PLAN_MESSAGE : undefined;
  const [step, setStep] = useState(0),
      [search, setSearch] = useState(""),
      [category, setCategory] = useState<Category>(),
      [form, setForm] = useState(freshForm),
      [categoryError, setCategoryError] = useState<string>(),
      [fields, setFields] = useState<Partial<Record<keyof AssignForm, string>>>({}),
      [failure, setFailure] = useState<string>(),
      [busy, setBusy] = useState(false),
      [success, setSuccess] = useState<CreatedAssignment>();
  const sending = useRef(false),
      heading = useRef<HTMLHeadingElement>(null);
  const visible = categories.filter((c) => normalize(c.name).includes(normalize(search)));
  function jump(index: number) {
    setFailure(undefined);
    setStep(index);
    requestAnimationFrame(() => heading.current?.focus());
  }
  function update<K extends keyof AssignForm>(key: K, value: AssignForm[K]) {
    setForm((old) => ({ ...old, [key]: value }));
    setFields((old) => ({ ...old, [key]: undefined }));
  }
  function next() {
    if (step === 0 && !category) {
      setCategoryError("Vui lòng chọn một chủ đề");
      return;
    }
    if (step === 1) {
      const errors = validateAssignSettings(form);
      setFields(errors);
      if (Object.keys(errors).length) return;
    }
    jump(step + 1);
  }
  async function submit() {
    if (sending.current || reason || !category) return;
    const errors = validateAssignSettings(form);
    if (Object.keys(errors).length) {
      jump(1);
      setFields(errors);
      return;
    }
    sending.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      setSuccess(
          await api.createAssignment(organizationId, info.classId, {
            categoryId: category.categoryId,
            title: form.title.trim(),
            maxAttempts: form.maxAttempts,
            ...(form.dueAt ? { dueAt: dueAtToUtc(form.dueAt).toISOString() } : {}),
          }),
      );
    } catch (e) {
      report(e);
      const code = errorCode(e);
      if (code === "CATEGORY_NOT_ASSIGNABLE") {
        jump(0);
        setCategoryError(errorText(e));
      } else if (code === "VALIDATION_ERROR") {
        jump(1);
        const field = e instanceof ApiError ? e.details.field : undefined;
        setFields({
          [field === "dueAt" || field === "maxAttempts" ? field : "title"]: errorText(e),
        });
      } else if (code !== "SUBSCRIPTION_INACTIVE") setFailure(errorText(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  if (success)
    return (
        <EmptyState
            icon={CheckCircle2}
            title={`Đã giao bài thành công: ${success.totalItems} ký hiệu, tối đa ${success.maxAttempts} lần làm`}
            text={info.name}
            action={
              <div className="inline-actions">
                <ActionLink to={root}>Về danh sách bài tập</ActionLink>
                <Button
                    variant="primary"
                    reason={reason}
                    onClick={() => {
                      setSuccess(undefined);
                      setCategory(undefined);
                      setCategoryError(undefined);
                      setForm(freshForm());
                      setSearch("");
                      jump(0);
                    }}
                >
                  Giao thêm bài
                </Button>
              </div>
            }
        />
    );
  return (
      <div className="stack">
        <RouteLink className="back-link" to={root}>
          <ArrowLeft size={18} aria-hidden="true" />
          Về danh sách bài tập
        </RouteLink>
        <div className="page-heading">
          <div>
            <div className="kicker">GIAO BÀI CHO LỚP</div>
            <h1>Giao bài</h1>
            <p>{info.name}</p>
          </div>
        </div>
        <Stepper
            labels={labels}
            step={step}
            onBack={(index) => {
              if (!busy) jump(index);
            }}
        />
        <Card className="wizard-body">
          <h2 ref={heading} tabIndex={-1}>
            {labels[step]}
          </h2>
          {step === 0 && (
              <>
                <p className="muted">Chọn một chủ đề ký hiệu để giao cho lớp.</p>
                <SearchInput
                    label="Tìm chủ đề…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
                {visible.length ? (
                    <div className="lesson-grid" role="group" aria-label="Chủ đề ký hiệu">
                      {visible.map((c) => (
                          <label className="check-row" key={c.categoryId}>
                            <input
                                type="radio"
                                name="category"
                                checked={category?.categoryId === c.categoryId}
                                onChange={() => {
                                  setCategory(c);
                                  setCategoryError(undefined);
                                }}
                            />
                            <span>
                      <strong>{c.name}</strong>
                      <small>{c.signCount} ký hiệu</small>
                    </span>
                          </label>
                      ))}
                    </div>
                ) : (
                    <EmptyState
                        icon={BookOpen}
                        title={
                          categories.length ? "Không tìm thấy chủ đề phù hợp" : "Chưa có chủ đề ký hiệu"
                        }
                    />
                )}{" "}
                {categoryError && <StatusBanner tone="error">{categoryError}</StatusBanner>}
              </>
          )}
          {step === 1 && (
              <>
                <Field label="Tiêu đề" error={fields.title}>
                  <input
                      required
                      value={form.title}
                      onChange={(e) => update("title", e.target.value)}
                  />
                </Field>
                <div className="form-grid">
                  <Field label="Hạn nộp" error={fields.dueAt}>
                    <input
                        type="datetime-local"
                        value={form.dueAt}
                        onChange={(e) => update("dueAt", e.target.value)}
                    />
                  </Field>
                  <Field label="Số lần làm tối đa" error={fields.maxAttempts}>
                    <input
                        type="number"
                        min={1}
                        step={1}
                        value={Number.isNaN(form.maxAttempts) ? "" : form.maxAttempts}
                        onChange={(e) => update("maxAttempts", e.target.valueAsNumber)}
                    />
                  </Field>
                </div>
                <p className="muted">Hạn nộp không bắt buộc · Giờ Việt Nam (UTC+7)</p>
              </>
          )}
          {step === 2 && (
              <>
                <div className="review-summary">
                  <div>
                    <IconBox icon={ListChecks} />
                    <div>
                      <h3>{form.title}</h3>
                      <p>
                        {category?.name} · {category?.signCount} ký hiệu
                      </p>
                      <p>
                        {form.dueAt
                            ? formatDeadline(dueAtToUtc(form.dueAt).toISOString())
                            : "Không có hạn"}{" "}
                        · Tối đa {form.maxAttempts} lần làm
                      </p>
                    </div>
                  </div>
                </div>
                <StatusBanner>
                  Bài được giao cho tất cả học viên đang ghi danh. Danh sách ký hiệu được chốt tại thời
                  điểm giao.
                </StatusBanner>
                {info.learnerCount === 0 && (
                    <StatusBanner tone="warning">Lớp chưa có học viên</StatusBanner>
                )}
              </>
          )}
          {failure && (
              <StatusBanner
                  tone="error"
                  action={
                    <Button disabled={busy} reason={reason} onClick={() => void submit()}>
                      Thử lại
                    </Button>
                  }
              >
                {failure}
              </StatusBanner>
          )}
          <div className="wizard-footer">
            {step ? (
                <Button disabled={busy} onClick={() => jump(step - 1)}>
                  <ArrowLeft size={18} aria-hidden="true" />
                  Quay lại
                </Button>
            ) : (
                <strong>{category?.name ?? "Chưa chọn chủ đề"}</strong>
            )}
            {step < 2 ? (
                <Button variant="primary" large onClick={next}>
                  Tiếp tục
                  <ArrowRight size={18} aria-hidden="true" />
                </Button>
            ) : (
                <Button
                    variant="primary"
                    large
                    disabled={busy}
                    reason={reason}
                    onClick={() => void submit()}
                >
                  <Send size={18} aria-hidden="true" />
                  {busy ? "Đang giao…" : "Giao bài"}
                </Button>
            )}
          </div>
        </Card>
      </div>
  );
}