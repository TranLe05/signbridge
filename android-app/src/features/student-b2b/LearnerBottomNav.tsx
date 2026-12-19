import {
    BookOpen,
    Camera,
    ClipboardList,
    GraduationCap,
    Layers,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import "../../components/layout/layout.css";

const learnerTabs = [
    {
        key: "classes",
        to: "/learner",
        label: "Lớp của tôi",
        icon: GraduationCap,
        match: (path: string) =>
            path === "/learner" ||
            path.startsWith("/learner/classes") ||
            (path.startsWith("/learner/assignments") && !path.endsWith("/result")),
    },
    {
        key: "dictionary",
        to: "/learner/dictionary",
        label: "Từ điển",
        icon: BookOpen,
        match: (path: string) =>
            path.startsWith("/learner/dictionary") ||
            path.startsWith("/dictionary") ||
            path.startsWith("/sign-detail"),
    },
    {
        key: "camera",
        to: "/learner/camera",
        label: "Camera",
        icon: Camera,
        match: (path: string) =>
            path.startsWith("/learner/camera") ||
            path.startsWith("/camera") ||
            path.startsWith("/recognition-result"),
    },
    {
        key: "flashcards",
        to: "/learner/flashcards",
        label: "Học",
        icon: Layers,
        match: (path: string) =>
            path.startsWith("/learner/flashcards") ||
            path.startsWith("/flashcards") ||
            path.startsWith("/learning"),
    },
    {
        key: "results",
        to: "/learner/results",
        label: "Kết quả",
        icon: ClipboardList,
        match: (path: string) =>
            path.startsWith("/learner/results") || path.endsWith("/result"),
    },
] as const;

export function LearnerBottomNav() {
    const { pathname } = useLocation();

    return (
        <nav
            className="bottom-navigation learner-b2b-bottom-nav"
            aria-label="Điều hướng học viên"
        >
            {learnerTabs.map(({ key, to, label, icon: Icon, match }) => {
                const active = match(pathname);
                return (
                    <Link
                        key={key}
                        to={to}
                        className={`bottom-navigation__item${active ? " is-active" : ""}`}
                        aria-current={active ? "page" : undefined}
                    >
                        <Icon size={20} aria-hidden="true" />
                        <span>{label}</span>
                    </Link>
                );
            })}
        </nav>
    );
}