import { useState } from "react";
import { ArrowLeft, BookOpen, UsersRound } from "lucide-react";
import { Navigate, NavLink, Outlet, useOutletContext, useParams } from "react-router-dom";
import { useApp, useDemoNavigation, useResource } from "../../classroom/classroom.context";
import { TEACHER_PLAN_MESSAGE } from "../../../config";
import { RouteLink } from "../../../components/b2b-ui/Button";
import { Card, IconBox, ResourceView } from "../../../components/b2b-ui/Surface";
import { Enrollment } from "../enrollment/Enrollment";
import { getTeacherClass, useCompany } from "../TeacherLayout";
import type { ClassSummary } from "../../classroom/classroom.types";
import "./ClassWorkspace.css";

export function ClassWorkspace() {
  const { classId = "" } = useParams(),
      { organizationId } = useCompany();
  const resource = useResource((api) => getTeacherClass(api, organizationId, classId), classId);
  return (
      <ResourceView resource={resource}>
        {(info) => <Content key={info.classId} info={info} />}
      </ResourceView>
  );
}
function Content({ info }: { info: ClassSummary }) {
  const { href } = useDemoNavigation(),
      { planInactive } = useApp(),
      { subscriptionActive } = useCompany(),
      [delta, setDelta] = useState(0);
  const root = `/teacher/classes/${info.classId}`,
      reason = planInactive || !subscriptionActive ? TEACHER_PLAN_MESSAGE : undefined;
  return (
      <div className="stack">
        <RouteLink className="back-link" to="/teacher/classes">
          <ArrowLeft size={18} aria-hidden="true" />
          Danh sách lớp
        </RouteLink>
        <Card className="class-workspace-head">
          <IconBox icon={UsersRound} />
          <div className="compact-stack">
            <h1>{info.name}</h1>
            <div className="meta">
            <span>
              <UsersRound size={16} aria-hidden="true" />
              Sĩ số: {info.learnerCount + delta}
            </span>
            </div>
          </div>
        </Card>
        <nav className="class-tabs" aria-label="Các mục của lớp">
          <NavLink to={href(`${root}/learners`)}>
            <UsersRound size={18} aria-hidden="true" />
            Học viên
          </NavLink>
          <NavLink to={href(`${root}/assignments`)}>
            <BookOpen size={18} aria-hidden="true" />
            Bài tập
          </NavLink>
        </nav>
        <Outlet
            context={
              {
                info,
                learnerCount: info.learnerCount + delta,
                reason,
                onChange: (n: number) => setDelta((value) => value + n),
              } satisfies ClassContext
            }
        />
      </div>
  );
}
interface ClassContext {
  info: ClassSummary;
  learnerCount: number;
  reason?: string;
  onChange: (n: number) => void;
}
export const useClass = () => useOutletContext<ClassContext>();
export function DefaultClassTab() {
  const { info } = useClass(),
      { href } = useDemoNavigation();
  return <Navigate replace to={href(`/teacher/classes/${info.classId}/learners`)} />;
}
export function LearnersTab() {
  const { info, onChange } = useClass();
  return <Enrollment classId={info.classId} onChange={onChange} />;
}