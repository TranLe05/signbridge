import {
  BadgeCheck,
  BookOpen,
  CircleAlert,
  FileQuestion,
  Info,
  LockKeyhole,
  LogIn,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ADMIN_CONTACT_LINK } from "../../config";
import { ApiError, errorText, isSessionError } from "../../features/classroom/classroom.api";
import { accountMessages, errorMessages } from "../../features/classroom/classroom.error-messages";
import { useApp } from "../../features/classroom/classroom.app-context";
import { homeFor } from "../../features/classroom/classroom.navigation";
import type { Resource } from "../../features/classroom/classroom.resource";
import { ActionLink, Button } from "./Button";
import "./b2b-ui.css";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`card ${className}`}>{children}</div>;
}

export function IconBox({ icon: Icon, tone = "mint" }: { icon: LucideIcon; tone?: string }) {
  return (
      <span className={`icon-box icon-${tone}`}>
      <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
    </span>
  );
}

export function Badge({
                        children,
                        tone = "neutral",
                      }: {
  children: ReactNode;
  tone?: "neutral" | "mint" | "success" | "warning" | "danger";
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function EmptyState({
                             title,
                             text,
                             action,
                             icon = BookOpen,
                           }: {
  title: string;
  text?: string;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
      <div className="empty-state">
        <IconBox icon={icon} />
        <h2>{title}</h2>
        {text && <p>{text}</p>}
        {action}
      </div>
  );
}

export function ErrorState({
                             message = "Không thể tải dữ liệu. Vui lòng thử lại.",
                             retry,
                           }: {
  message?: string;
  retry: () => void;
}) {
  return (
      <div aria-live="assertive">
        <EmptyState
            title="Đã xảy ra lỗi"
            text={message}
            icon={CircleAlert}
            action={<Button onClick={retry}>Thử lại</Button>}
        />
      </div>
  );
}

export function Skeleton({ label = "Đang tải dữ liệu" }: { label?: string }) {
  return (
      <div className="skeleton card" role="status" aria-label={label}>
        <span />
        <span />
        <span />
      </div>
  );
}

export function StatusBanner({
                               children,
                               tone = "info",
                               action,
                             }: {
  children: ReactNode;
  tone?: "info" | "warning" | "error";
  action?: ReactNode;
}) {
  const Icon = tone === "error" ? CircleAlert : tone === "warning" ? TriangleAlert : Info;
  return (
      <div
          className={`banner banner-${tone}`}
          role={tone === "error" ? "alert" : "status"}
          aria-live={tone === "error" ? "assertive" : "polite"}
      >
        <Icon size={19} aria-hidden="true" />
        <div>{children}</div>
        {action}
      </div>
  );
}

export function Toast({ message }: { message: string }) {
  return (
      <div className="toast-region" aria-live="polite" aria-atomic="true">
        {message && (
            <div className="toast">
              <BadgeCheck size={19} aria-hidden="true" />
              {message}
            </div>
        )}
      </div>
  );
}

export function Table({ children, label }: { children: ReactNode; label: string }) {
  return (
      <div className="table-wrap" tabIndex={0} role="region" aria-label={label}>
        <table>{children}</table>
      </div>
  );
}

export function ForbiddenPage({
                                message = errorMessages.FORBIDDEN,
                                contact = false,
                              }: {
  message?: string;
  contact?: boolean;
}) {
  const { user } = useApp();
  return (
      <EmptyState
          icon={LockKeyhole}
          title={contact ? "Không thể truy cập tài khoản" : message}
          text={contact ? message : undefined}
          action={
            contact ? (
                <a className="button button-secondary" href={ADMIN_CONTACT_LINK}>
                  Liên hệ quản trị công ty
                </a>
            ) : (
                <ActionLink to={homeFor(user?.role)} variant="primary">
                  Về trang chủ
                </ActionLink>
            )
          }
      />
  );
}

export function NotFoundPage({ message = errorMessages.NOT_FOUND }: { message?: string }) {
  const { user } = useApp();
  return (
      <EmptyState
          icon={FileQuestion}
          title={message}
          action={
            <ActionLink to={homeFor(user?.role)} variant="primary">
              Về trang chủ
            </ActionLink>
          }
      />
  );
}

export function SessionExpired() {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  for (const key of ["role", "scenario", "fault"]) params.delete(key);
  const next = pathname + (params.size ? `?${params}` : "");
  return (
      <EmptyState
          icon={LogIn}
          title="Phiên đăng nhập đã hết hạn"
          text="Vui lòng đăng nhập lại để tiếp tục."
          action={
            <Link className="button button-primary" to={`/login?${new URLSearchParams({ next })}`}>
              Đăng nhập lại
            </Link>
          }
      />
  );
}

export function ResourceView<T>({
                                  resource,
                                  notFound,
                                  children,
                                }: {
  resource: Resource<T>;
  notFound?: string;
  children: (data: T) => ReactNode;
}) {
  const { data, error, loading, retry } = resource;
  if (loading) return <Skeleton />;
  if (isSessionError(error)) return <SessionExpired />;
  if (error instanceof ApiError) {
    if (error.code === "NOT_FOUND") return <NotFoundPage message={notFound} />;
    if (error.code === "FORBIDDEN") {
      const reason = error.details.reason;
      return (
          <ForbiddenPage
              message={
                reason === "CLASS_OWNER"
                    ? accountMessages.classOwner
                    : reason === "ACCOUNT_INVITED"
                        ? accountMessages.invited
                        : reason === "ACCOUNT_INACTIVE"
                            ? accountMessages.inactive
                            : undefined
              }
              contact={reason === "ACCOUNT_INVITED" || reason === "ACCOUNT_INACTIVE"}
          />
      );
    }
  }
  if (error) return <ErrorState message={errorText(error)} retry={retry} />;
  return data === undefined ? null : <>{children(data)}</>;
}