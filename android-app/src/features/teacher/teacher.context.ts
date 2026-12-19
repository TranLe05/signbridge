import { createContext, useContext } from "react";
import { ApiError, type R04Client } from "./../classroom/classroom.api";
import type { Organization } from "./../classroom/classroom.types";

export const CompanyContext = createContext<Organization | null>(null);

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
