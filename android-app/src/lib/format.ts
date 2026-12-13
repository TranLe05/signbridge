export const LOCAL_TIME_ZONE = "Asia/Ho_Chi_Minh";

export function formatDate(value: string | null, timeZone = LOCAL_TIME_ZONE) {
  if (!value) return "Không có hạn";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone,
  }).format(new Date(value));
}

export function formatDeadline(value: string | null) {
  if (!value) return "Không có hạn";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: LOCAL_TIME_ZONE,
  }).format(new Date(value));
}

export const teacherName = (teacher: { displayName: string | null; email: string } | null) =>
    teacher?.displayName ?? teacher?.email ?? "Chưa có giáo viên";

export function initials(name: string) {
  return name
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((word) => word[0])
      .join("")
      .toUpperCase();
}