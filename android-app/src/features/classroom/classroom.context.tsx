import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { createApi, createR04Client, errorCode, isSessionError } from "./classroom.api";
import { httpTransport } from "./classroom.http";
import { demoUsers } from "./classroom.seed";
import type { DemoRole, Scenario, User } from "./classroom.types";
import { homeFor } from "./classroom.navigation";
import { AppContext } from "./classroom.app-context";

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
      () => import.meta.env.MODE === "test"
          ? createApi(user, scenario, mutationFault)
          : createR04Client(httpTransport),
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
