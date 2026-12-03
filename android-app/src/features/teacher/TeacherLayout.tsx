import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useOutletContext } from "react-router-dom";
import { ChevronDown, Layers3, LogOut } from "lucide-react";
import { DesktopPortalLayout } from "../../components/layout/DesktopPortalLayout";
import { ResourceView, StatusBanner, Toast } from "../../components/b2b-ui/Surface";
import { TEACHER_PLAN_MESSAGE } from "../../config";
import { initials } from "../../lib/format";
import { ApiError, type R04Client } from "../classroom/classroom.api";
import { useApp, useResource } from "../classroom/classroom.context";
import type { Organization } from "../classroom/classroom.types";
import type { OrganizationOutletContext } from "../../routes/OrganizationRoleRoute";
import "./TeacherLayout.css";

const CompanyContext = createContext<Organization | null>(null);

export function useCompany() {
    const company = useContext(CompanyContext);
    if (!company) throw new Error("Thiếu thông tin công ty");
    return company;
}

export async function getTeacherClass(api: R04Client, organizationId: string, classId: string) {
    const classes = await api.listClasses(organizationId);
    const item = classes.find((c) => c.classId === classId);
    if (item) return item;
    await api.listEnrollments(organizationId, classId);
    throw new ApiError("NOT_FOUND");
}

const teacherNav = [{ to: "/teacher/classes", label: "Lớp học", icon: Layers3 }];

export function TeacherLayout() {
    const { organization } = useOutletContext<OrganizationOutletContext>();
    const { user, message, logout, planInactive } = useApp();
    const { pathname } = useLocation();
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const companyResource = useResource((api) => api.getOrganization());

    const teacherName = user?.displayName ?? user?.email ?? "Nguyễn Minh Anh";

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setMenuOpen(false);
            }
        }
        function handleEscape(event: KeyboardEvent) {
            if (event.key === "Escape") setMenuOpen(false);
        }
        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("keydown", handleEscape);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleEscape);
        };
    }, []);

    function handleLogout() {
        setMenuOpen(false);
        localStorage.removeItem("signbridge.auth.session");
        logout();
    }

    const currentSection = pathname.endsWith("/assign")
        ? "Giao bài"
        : pathname.match(/\/teacher\/classes\/[^/]+/)
            ? "Chi tiết lớp"
            : "Lớp học";

    const userMenu = (
        <div className="teacher-account" ref={menuRef}>
            <button
                type="button"
                className="teacher-account__trigger"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((open) => !open)}
            >
        <span className="teacher-account__avatar" aria-hidden="true">
          {initials(teacherName)}
        </span>
                <span className="teacher-account__info">
          <strong>{teacherName}</strong>
          <small>Giáo viên</small>
        </span>
                <ChevronDown
                    size={17}
                    aria-hidden="true"
                    className={`teacher-account__chevron ${menuOpen ? "is-open" : ""}`}
                />
            </button>

            {menuOpen && (
                <div className="teacher-account__menu" role="menu">
                    <button
                        type="button"
                        role="menuitem"
                        className="teacher-account__logout"
                        onClick={handleLogout}
                    >
                        <LogOut size={16} aria-hidden="true" />
                        Đăng xuất
                    </button>
                </div>
            )}
        </div>
    );

    return (
        <DesktopPortalLayout
            organizationName={companyResource.data?.name ?? organization.name}
            portalTitle="Giảng dạy"
            currentSection={currentSection}
            navItems={teacherNav}
            headerRight={userMenu}
        >
            <ResourceView resource={companyResource}>
                {(company) => (
                    <CompanyContext.Provider value={company}>
                        <div className="stack">
                            {(planInactive || !company.subscriptionActive) && (
                                <StatusBanner tone="warning">{TEACHER_PLAN_MESSAGE}</StatusBanner>
                            )}
                            <Outlet />
                        </div>
                    </CompanyContext.Provider>
                )}
            </ResourceView>
            <Toast message={message} />
        </DesktopPortalLayout>
    );
}