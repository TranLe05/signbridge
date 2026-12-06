import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { createApi, errorCode, isSessionError, type R04Client } from "./classroom.api";
import { demoUsers } from "./classroom.seed";
import type { DemoRole, Role, Scenario, User } from "./classroom.types";

export const roles: Partial<Record<DemoRole, string>> = {
  teacher: "Giáo viên",
  "teacher-invited": "Giáo viên đã mời",
  "teacher-inactive": "Giáo viên ngừng kích hoạt",
  learner: "Học viên",
  "learner-unassigned": "Học viên chưa có lớp",
};

export const scenarios: Record<Scenario, string> = {
  normal: "Bình thường",
  empty: "Không có dữ liệu",
  slow: "Tải chậm",
  error: "Lỗi máy chủ",
  "plan-inactive": "Gói đã hết hạn",
  "session-expired": "Phiên đăng nhập hết hạn",
};

const AppContext = createContext<{
  user: User | null;
  role: DemoRole | null;
  scenario: Scenario;
  api: R04Client;
  expired: boolean;
  planInactive: boolean;
  loginAs: (user: User) => void;
  logout: () => void;
  toast: (message: string) => void;
  message: string;
  report: (e: unknown) => void;
  setDemo: (role: DemoRole | null, scenario: Scenario, mutationFault?: boolean) => void;
  mutationFault: boolean;
} | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();

  const [loggedIn, setLoggedIn] = useState<User | null | undefined>(undefined);
  const [role, setRole] = useState<DemoRole | null>(null);
  const [scenario, setScenario] = useState<Scenario>("normal");
  const [mutationFault, setMutationFault] = useState(false);

  const inferredRole: DemoRole | null =
      role ??
      (loggedIn === undefined
          ? /^\/teacher(?:\/|$)/.test(location.pathname)
              ? "teacher"
              : /^\/(?:learner|student(?:-b2b)?)(?:\/|$)/.test(location.pathname)
                  ? "learner"
                  : null
          : null);

  const user = inferredRole ? demoUsers[inferredRole] : (loggedIn ?? null);
  const api = useMemo(
      () => createApi(user, scenario, mutationFault),
      [user, scenario, mutationFault],
  );

  const [expired, setExpired] = useState(false);
  const [inactive, setInactive] = useState(false);
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const toast = useCallback((text: string) => {
    setMessage(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(""), 4500);
  }, []);

  const report = useCallback((error: unknown) => {
    if (isSessionError(error)) setExpired(true);
    if (errorCode(error) === "SUBSCRIPTION_INACTIVE") setInactive(true);
  }, []);

  function setDemo(
      nextRole: DemoRole | null,
      nextScenario: Scenario,
      failMutation = mutationFault,
  ) {
    setExpired(false);
    setInactive(false);
    setRole(nextRole);
    setScenario(nextScenario);
    setMutationFault(nextScenario === "error" && failMutation);

    if (nextRole && nextRole !== role) {
      navigate(homeFor(demoUsers[nextRole].role), { replace: true });
    }
  }

  return (
      <AppContext.Provider
          value={{
            user,
            role,
            scenario,
            api,
            expired: expired || scenario === "session-expired",
            planInactive: inactive || scenario === "plan-inactive",
            loginAs: (person) => {
              setExpired(false);
              setInactive(false);
              setRole(null);
              setLoggedIn(person);
            },
            logout: () => {
              setExpired(false);
              setInactive(false);
              setRole(null);
              setLoggedIn(null);
              navigate("/login");
            },
            toast,
            message,
            report,
            setDemo,
            mutationFault,
          }}
      >
        {children}
      </AppContext.Provider>
  );
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("Thiếu ngữ cảnh ứng dụng");
  return value;
}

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

export type Resource<T> = { data?: T; error?: unknown; loading: boolean; retry: () => void };

export function useResource<T>(
    load: (api: R04Client) => Promise<T>,
    key = "",
    stableApi?: R04Client,
): Resource<T> {
  const { api } = useApp();
  const client = stableApi ?? api;
  const latest = useRef(load);
  latest.current = load;
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    version: number;
    api: R04Client;
    data?: T;
    error?: unknown;
  }>();

  useEffect(() => {
    let active = true;
    const source = { key, version, api: client };
    void latest.current(client).then(
        (data) => {
          if (active) setResult({ ...source, data });
        },
        (error) => {
          if (active) setResult({ ...source, error });
        },
    );
    return () => {
      active = false;
    };
  }, [client, key, version]);

  const current =
      result?.api === client && result.key === key && result.version === version ? result : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loading: !current,
    retry: () => setVersion((v) => v + 1),
  };
}