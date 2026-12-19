import {useEffect, useRef, useState, type ReactNode} from "react";
import {ChevronDown, LogOut, Settings} from "lucide-react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import signBridgeLogo from "../../assets/branding/img.png";
import "../../components/layout/layout.css";
import "../../components/b2b-ui/b2b-ui.css";
import {RouteLink} from "../../components/b2b-ui/Button";
import {StatusBanner, Toast} from "../../components/b2b-ui/Surface";
import {LEARNER_PLAN_MESSAGE} from "../../config";
import {initials} from "../../lib/format";
import {useApp} from "../classroom/classroom.app-context";
import { LearnerBottomNav } from "./LearnerBottomNav";
import { LearnerLayoutContext, setLearnerWorkspaceMode } from "./learner-layout";
import "./LearnerB2BLayout.css";

export function LearnerB2BLayout({
                                     children,
                                     fullScreen = false,
                                 }: {
    children?: ReactNode;
    fullScreen?: boolean;
}) {
    const navigate = useNavigate();
    const {user, message, logout, planInactive} = useApp();
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    const { pathname } = useLocation();
    const showBottomTabs = !fullScreen;
    const hideTopbar =
        fullScreen ||
        pathname.startsWith("/learner/settings") ||
        pathname.startsWith("/settings") ||
        pathname.startsWith("/learner/profile");
    const learnerName = user?.displayName ?? user?.email ?? "Học viên";

    useEffect(() => {
        setLearnerWorkspaceMode(true);
    }, []);

    useEffect(() => {
        function onOutside(event: MouseEvent) {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setMenuOpen(false);
            }
        }

        function onEscape(event: KeyboardEvent) {
            if (event.key === "Escape") setMenuOpen(false);
        }

        document.addEventListener("mousedown", onOutside);
        document.addEventListener("keydown", onEscape);
        return () => {
            document.removeEventListener("mousedown", onOutside);
            document.removeEventListener("keydown", onEscape);
        };
    }, []);

    function handleLogout() {
        setMenuOpen(false);
        setLearnerWorkspaceMode(false);
        localStorage.removeItem("signbridge.auth.session");
        logout();
    }

    return (
        <div className="app-page">
            <div className="app-screen learner-b2b-screen b2b-scope">
                {!hideTopbar && (
                    <header className="learner-b2b-topbar">
                        <RouteLink className="learner-b2b-brand" to="/learner">
                            <img src={signBridgeLogo} alt="" aria-hidden="true"/>
                            <span className="learner-b2b-brand__name">
                <span className="learner-b2b-brand__sign">Sign</span>
                <span className="learner-b2b-brand__bridge">Bridge</span>
              </span>
                        </RouteLink>

                        <div className="learner-b2b-account" ref={menuRef}>
                            <button
                                type="button"
                                className="learner-b2b-account__trigger"
                                aria-label={`Tài khoản ${learnerName}`}
                                aria-expanded={menuOpen}
                                aria-haspopup="menu"
                                onClick={() => setMenuOpen((open) => !open)}
                            >
                <span className="avatar" aria-hidden="true">
                  {initials(learnerName)}
                </span>
                                <ChevronDown
                                    size={16}
                                    aria-hidden="true"
                                    className={menuOpen ? "is-open" : ""}
                                />
                            </button>

                            {menuOpen && (
                                <div className="learner-b2b-account__menu" role="menu">
                                    <div className="learner-b2b-account__name">{learnerName}</div>
                                    <button
                                        type="button"
                                        role="menuitem"
                                        className="learner-b2b-account__item"
                                        onClick={() => {
                                            setMenuOpen(false);
                                            navigate("/learner/settings");
                                        }}
                                    >
                                        <Settings size={16} aria-hidden="true"/>
                                        Cài đặt
                                    </button>
                                    <button
                                        type="button"
                                        role="menuitem"
                                        className="learner-b2b-account__logout"
                                        onClick={handleLogout}
                                    >
                                        <LogOut size={16} aria-hidden="true"/>
                                        Đăng xuất
                                    </button>
                                </div>
                            )}
                        </div>
                    </header>
                )}

                <main className="app-content learner-b2b-content">
                    <LearnerLayoutContext.Provider value={true}>
                        <div className="stack learner-b2b-stack">
                            {planInactive && (
                                <StatusBanner tone="warning">{LEARNER_PLAN_MESSAGE}</StatusBanner>
                            )}
                            {children ?? <Outlet/>}
                        </div>
                    </LearnerLayoutContext.Provider>
                </main>

                {showBottomTabs && <LearnerBottomNav/>}

                <Toast message={message}/>
            </div>
        </div>
    );
}