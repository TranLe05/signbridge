import { createContext, useContext } from "react";
import type { R04Client } from "./classroom.api";
import type { DemoRole, Scenario, User } from "./classroom.types";

export interface AppContextValue {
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
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("Thiếu ngữ cảnh ứng dụng");
  return value;
}
