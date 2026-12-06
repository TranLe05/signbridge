import { errorCode, errorText, isSessionError } from "../../classroom/classroom.client";
import { normalize } from "../classes/utils";
import type { Member, MemberStatus } from "../../classroom/classroom.types";

export const memberStatusLabel: Record<MemberStatus, string> = {
  invited: "Đã mời",
  active: "Đang hoạt động",
  inactive: "Ngừng kích hoạt",
};
export function filterMembers(members: Member[], search: string) {
  const needle = normalize(search);
  return members.filter((m) => normalize(`${m.displayName ?? ""} ${m.email}`).includes(needle));
}
export function enrollmentError(e: unknown) {
  return errorCode(e) === "NOT_FOUND" ? "Không tìm thấy học viên" : errorText(e);
}
export async function enrollSequentially(
    members: Member[],
    add: (memberId: string) => Promise<unknown>,
) {
  const added: Member[] = [],
      failed: { member: Member; error: unknown }[] = [];
  for (const member of members) {
    try {
      await add(member.memberId);
      added.push(member);
    } catch (error) {
      failed.push({ member, error });
      if (isSessionError(error)) break;
    }
  }
  return { added, failed };
}