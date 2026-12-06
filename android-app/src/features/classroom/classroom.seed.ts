import type {
  AssignmentDetail,
  Category,
  DemoRole,
  Organization,
  Question,
  Submission,
  User,
} from "./classroom.types.ts";
export const demoPassword = "signbridge123";
export const ORG_A = "org-a",
    ORG_B = "org-b";
const person = (
    memberId: string,
    email: string,
    displayName: string | null,
    role: User["role"],
    status: User["status"] = "active",
    organizationId = ORG_A,
): User => ({
  memberId,
  email: `${email}@signbridge.vn`,
  displayName,
  role,
  status,
  organizationId,
});
export const owner = person("o-1", "admin", "Nguyễn Thanh An", "owner");
export const teacher = person("t-1", "giaovien", "Nguyễn Minh Anh", "teacher");
const invited = person("t-2", "giaovien.moi", "Lê Phương Thảo", "teacher", "invited");
const inactive = person("t-3", "giaovien.ngung", "Hoàng Minh Vũ", "teacher", "inactive");
const names = [
  "Trần Gia Hân",
  "Lê Minh Khang",
  "Phạm Thảo Vy",
  "Nguyễn Hoàng Nam",
  "Vũ Phương Linh",
  "Đỗ Đức Anh",
  "Bùi Ngọc Hà",
  "Hoàng Tuấn Kiệt",
  "Đặng Ánh Dương",
  null,
  "Nguyễn Hải Yến",
  "Trịnh Thanh Tâm",
];
const learners = names.map((name, index) =>
    person(
        `m-${index + 1}`,
        index === 0
            ? "hocvien"
            : index === 9
                ? "chuaxeplop"
                : index === 11
                    ? "hocvien.ngung"
                    : `hocvien${index + 1}`,
        name,
        "learner",
        index === 10 ? "invited" : index === 11 ? "inactive" : "active",
    ),
);
export const learner = learners[0];
export const demoUsers: Record<DemoRole, User> = {
  owner,
  teacher,
  "teacher-invited": invited,
  "teacher-inactive": inactive,
  learner,
  "learner-unassigned": learners[9],
};
export const seedPeople = () =>
    [
      owner,
      teacher,
      invited,
      inactive,
      ...learners,
      person("o-b", "admin.b", "Đỗ Mai Hương", "owner", "active", ORG_B),
      person("m-b", "hocvien.b", null, "learner", "active", ORG_B),
    ].map((p) => ({ ...p }));
export const organizations: Organization[] = [
  {
    organizationId: ORG_A,
    name: "CLB Ngôn Ngữ Ký Hiệu SOL",
    seatLimit: 10,
    seatsUsed: 10,
    subscriptionActive: true,
  },
  {
    organizationId: ORG_B,
    name: "Công ty B",
    seatLimit: 10,
    seatsUsed: 1,
    subscriptionActive: true,
  },
];
export const relative = (days: number) => new Date(Date.now() + days * 86400000).toISOString();
export interface StoredClass {
  classId: string;
  organizationId: string;
  name: string;
  teacherMemberId: string | null;
  enrollments: Set<string>;
}
export function seedClasses(): StoredClass[] {
  return [
    {
      classId: "c-101",
      organizationId: ORG_A,
      name: "Ký hiệu cơ bản K12A",
      teacherMemberId: "t-1",
      enrollments: new Set(["m-1", "m-2", "m-3", "m-4", "m-5", "m-6", "m-12"]),
    },
    {
      classId: "c-102",
      organizationId: ORG_A,
      name: "Giao tiếp công sở",
      teacherMemberId: "t-1",
      enrollments: new Set(["m-1", "m-7", "m-8"]),
    },
    {
      classId: "c-103",
      organizationId: ORG_A,
      name: "Thực hành theo nhóm",
      teacherMemberId: null,
      enrollments: new Set(["m-1"]),
    },
    {
      classId: "c-900",
      organizationId: ORG_A,
      name: "Ký hiệu và cộng đồng",
      teacherMemberId: "t-3",
      enrollments: new Set(["m-2"]),
    },
    {
      classId: "c-b-101",
      organizationId: ORG_B,
      name: "Lớp Công ty B",
      teacherMemberId: null,
      enrollments: new Set(["m-b"]),
    },
  ];
}
const vocabulary = [
  [
    "cat-1",
    "Giao tiếp cơ bản",
    [
      "Xin chào",
      "Cảm ơn",
      "Xin lỗi",
      "Tạm biệt",
      "Vâng",
      "Không",
      "Vui lòng",
      "Giúp đỡ",
      "Tên",
      "Bạn",
    ],
  ],
  [
    "cat-2",
    "Gia đình và bạn bè",
    ["Gia đình", "Bố", "Mẹ", "Anh trai", "Chị gái", "Bạn bè", "Em gái", "Ông", "Bà", "Con"],
  ],
  [
    "cat-3",
    "Giao tiếp công sở",
    [
      "Cuộc họp",
      "Đồng nghiệp",
      "Lịch hẹn",
      "Công việc",
      "Thời gian",
      "Báo cáo",
      "Thảo luận",
      "Văn phòng",
      "Dự án",
      "Ý kiến",
    ],
  ],
  ["cat-4", "Địa điểm và chỉ đường", ["Bên trái", "Bên phải"]],
] as const;
const media = `${import.meta.env.BASE_URL}demo-media/`;
export const categories: Category[] = vocabulary.map(([categoryId, name, words]) => ({
  categoryId,
  name,
  signCount: words.length,
}));
// The answer key is stored separately and is never part of an assignment response.
export function snapshot(
    categoryId: string,
): { questions: AssignmentDetail["questions"]; answerKey: Record<string, string> } | undefined {
  const pack = vocabulary.find(([id]) => id === categoryId);
  if (!pack || pack[2].length < 4) return;
  const words: readonly string[] = pack[2];
  const answerKey: Record<string, string> = {};
  const questions = words.map((_, i): Question => {
    const itemId = `${categoryId}-item-${i + 1}`;
    const offset = i % 4;
    const options = Array.from({ length: 4 }, (_, j) => {
      const index = (i + j - offset + words.length) % words.length;
      return { signId: `${categoryId}-sign-${index + 1}`, word: words[index] };
    });
    answerKey[itemId] = `${categoryId}-sign-${i + 1}`;
    return {
      itemId,
      videoUrl: i % 4 === 3 ? null : `${media}video.webm`,
      motionUrl: i % 4 === 1 ? null : `${media}motion.webm`,
      options,
    };
  });
  return { questions, answerKey };
}
export interface StoredAssignment {
  assignmentId: string;
  classId: string;
  title: string;
  dueAt: string | null;
  maxAttempts: number;
  assignedAt: string;
  audience: Set<string>;
  questions: Question[];
  answerKey: Record<string, string>;
  attempts: Map<string, Submission[]>;
}
export function seedAssignments(): StoredAssignment[] {
  function make(
      assignmentId: string,
      classId: string,
      categoryId: string,
      title: string,
      dueAt: string | null,
      audience: string[],
      scores: [string, number][] = [],
  ): StoredAssignment {
    const data = snapshot(categoryId)!;
    return {
      assignmentId,
      classId,
      title,
      dueAt,
      maxAttempts: 3,
      assignedAt: relative(-5),
      audience: new Set(audience),
      ...data,
      attempts: new Map(
          scores.map(([id, score]) => [
            id,
            [
              {
                attemptNo: 1,
                score,
                bestScore: score,
                total: data.questions.length,
                attemptsLeft: 2,
                completedAt: relative(-3),
              },
            ],
          ]),
      ),
    };
  }
  const group = ["m-1", "m-2", "m-3", "m-4", "m-5", "m-6", "m-12"];
  return [
    make("a-101", "c-101", "cat-1", "Chào hỏi và giới thiệu", relative(4), group, [
      ["m-2", 8],
      ["m-3", 9],
    ]),
    make("a-102", "c-101", "cat-2", "Gia đình và bạn bè", null, group, [
      ["m-1", 9],
      ["m-2", 7],
      ["m-4", 10],
    ]),
    make("a-103", "c-101", "cat-3", "Trao đổi trong cuộc họp", relative(-2), group, [["m-2", 6]]),
    make("a-b-101", "c-b-101", "cat-1", "Bài của Công ty B", null, ["m-b"]),
  ];
}
