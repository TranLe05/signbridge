export function normalize(value: string) {
  return value
      .trim()
      .toLocaleLowerCase("vi")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/đ/g, "d");
}
export const validateClassForm = (name: string) =>
    name.trim() ? undefined : "Vui lòng nhập tên lớp";
