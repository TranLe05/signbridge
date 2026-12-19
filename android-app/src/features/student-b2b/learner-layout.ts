import { createContext, useContext } from "react";

export const LearnerLayoutContext = createContext(false);

export function useIsInsideLearnerLayout() {
  return useContext(LearnerLayoutContext);
}

const LEARNER_MODE_KEY = "signbridge.b2b.learner_mode";

export function setLearnerWorkspaceMode(active: boolean) {
  try {
    if (active) sessionStorage.setItem(LEARNER_MODE_KEY, "1");
    else sessionStorage.removeItem(LEARNER_MODE_KEY);
  } catch {
    /* Bỏ qua nếu trình duyệt chặn storage */
  }
}

export function isLearnerWorkspaceActive() {
  try {
    return sessionStorage.getItem(LEARNER_MODE_KEY) === "1";
  } catch {
    return false;
  }
}
