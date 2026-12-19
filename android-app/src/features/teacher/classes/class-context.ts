import { useOutletContext } from "react-router-dom";
import type { ClassSummary } from "../../classroom/classroom.types";

export interface ClassContext {
  info: ClassSummary;
  learnerCount: number;
  reason?: string;
  onChange: (n: number) => void;
}

export const useClass = () => useOutletContext<ClassContext>();
