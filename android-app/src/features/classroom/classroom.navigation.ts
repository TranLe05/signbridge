import { useLocation, useNavigate } from "react-router-dom";
import type { Role } from "./classroom.types";

export function homeFor(role?: Role) {
  return role === "teacher"
      ? "/teacher/classes"
      : role === "owner"
          ? "/company"
          : role === "learner"
              ? "/learner"
              : "/login";
}

export function useDemoNavigation() {
  const { search, pathname } = useLocation();
  const navigate = useNavigate();

  return {
    href: (to: string) => to,
    go: (to: string, replace = false, state?: unknown) => navigate(to, { replace, state }),
    next: pathname + search,
  };
}
