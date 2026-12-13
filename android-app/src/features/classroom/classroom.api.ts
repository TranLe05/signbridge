import type {
  AssignmentStatus,
  ClassResult,
  ClassSummary,
  Member,
  MemberStatus,
  Organization,
  Progress,
  Scenario,
  SubmissionInput,
  SuccessEnvelope,
  Teacher,
  User,
} from "./classroom.types";
import {
  API_BASE,
  ApiError,
  TransportError,
  createR04Client,
  type ErrorDetails,
  type Method,
} from "./classroom.client";
import type { ErrorCode } from "./classroom.error-messages";
import {
  categories,
  demoPassword,
  organizations,
  seedAssignments,
  seedClasses,
  seedPeople,
  snapshot,
  type StoredAssignment,
  type StoredClass,
} from "./classroom.seed";
export * from "./classroom.client";

type Invite = { memberId: string; state: "valid" | "expired" | "revoked" };
let people: User[],
    classes: StoredClass[],
    assignments: StoredAssignment[],
    invitations: Map<string, Invite>,
    sequence: number;
export function resetMock() {
  people = seedPeople();
  classes = seedClasses();
  assignments = seedAssignments();
  sequence = 1000;
  invitations = new Map([
    ["inv-demo", { memberId: "t-2", state: "valid" }],
    ["inv-expired", { memberId: "t-2", state: "expired" }],
    ["inv-revoked", { memberId: "t-2", state: "revoked" }],
  ]);
}
resetMock();
const fail = (code: ErrorCode, details?: ErrorDetails): never => {
  throw new ApiError(code, details);
};
const required = <T>(value: T | undefined): T => value ?? fail("NOT_FOUND");
const numberId = (prefix: string) => `${prefix}-${++sequence}`;
const memberDto = ({ memberId, email, displayName, role, status }: User): Member => ({
  memberId,
  email,
  displayName,
  role,
  status,
});
const enrollmentDto = ({ memberId, email, displayName, status }: User) => ({
  memberId,
  email,
  displayName,
  status,
});
const teacherDto = ({ memberId, email, displayName }: User): Teacher => ({
  memberId,
  email,
  displayName,
});
const expired = (item: StoredAssignment, now = Date.now()) =>
    item.dueAt !== null && Date.parse(item.dueAt) <= now;
const history = (item: StoredAssignment, m: string) => item.attempts.get(m) ?? [];
function learnerStatus(item: StoredAssignment, m: string): AssignmentStatus {
  return history(item, m).length ? "completed" : expired(item) ? "closed" : "todo";
}
function classAssignments(classId: string) {
  return assignments.filter((a) => a.classId === classId);
}
function classTeacher(c: StoredClass) {
  const t = people.find((p) => p.memberId === c.teacherMemberId);
  return t ? teacherDto(t) : null;
}
function counts(items: StoredAssignment[], since = -Infinity, through = Infinity) {
  return items.reduce(
      (acc, item) => {
        acc.assignedCount += item.audience.size;
        acc.completedCount += [...item.audience].filter((m) =>
            history(item, m).some(
                (s) => Date.parse(s.completedAt) >= since && Date.parse(s.completedAt) <= through,
            ),
        ).length;
        return acc;
      },
      { assignedCount: 0, completedCount: 0 },
  );
}
function classDto(c: StoredClass): ClassSummary {
  return {
    classId: c.classId,
    name: c.name,
    teacher: classTeacher(c),
    learnerCount: c.enrollments.size,
    ...counts(classAssignments(c.classId)),
  };
}
const cleanEmail = (value: unknown) => {
  if (typeof value !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()))
    return fail("VALIDATION_ERROR", { field: "email" });
  return value.trim().toLowerCase();
};
const text = (value: unknown, field: string) =>
    typeof value === "string" && value.trim() ? value.trim() : fail("VALIDATION_ERROR", { field });
const seatsUsed = (o: string) =>
    people.filter((p) => p.organizationId === o && p.role === "learner" && p.status === "active")
        .length;

export function createMockTransport(
    session: User | null,
    scenario: Scenario = "normal",
    mutationFault = false,
) {
  let failMutation = mutationFault;
  const subscriptionActive = scenario !== "plan-inactive";
  const checkPlan = () => {
    if (!subscriptionActive) fail("SUBSCRIPTION_INACTIVE");
  };
  const pause = async () => {
    if (import.meta.env.MODE !== "test")
      await new Promise<void>((resolve) =>
          setTimeout(resolve, scenario === "slow" ? 600 : 300 + Math.random() * 300),
      );
  };
  function actor(allowPending = false): User {
    if (!session) return fail("UNAUTHORIZED");
    const user = required(people.find((p) => p.memberId === session.memberId));
    if (!allowPending && user.status !== "active")
      fail("FORBIDDEN", {
        reason: user.status === "invited" ? "ACCOUNT_INVITED" : "ACCOUNT_INACTIVE",
      });
    return user;
  }
  function allow(u: User, ...roles: User["role"][]) {
    if (!roles.includes(u.role)) fail("FORBIDDEN");
  }
  function company(o: string, u: User) {
    return required(
        organizations.find((org) => org.organizationId === o && o === u.organizationId),
    );
  }
  function person(o: string, m: string) {
    return required(people.find((p) => p.organizationId === o && p.memberId === m));
  }
  function course(o: string, c: string) {
    return required(classes.find((item) => item.organizationId === o && item.classId === c));
  }
  function ownClass(u: User, c: StoredClass) {
    allow(u, "owner", "teacher");
    if (u.role === "teacher" && c.teacherMemberId !== u.memberId)
      fail("FORBIDDEN", { reason: "CLASS_OWNER" });
  }
  function learnerClass(u: User, c: string) {
    const item = course(u.organizationId, c);
    if (!item.enrollments.has(u.memberId)) fail("NOT_FOUND");
    return item;
  }
  function availableAssignments(u: User) {
    return assignments.filter(
        (a) =>
            a.audience.has(u.memberId) &&
            classes.some(
                (c) =>
                    c.classId === a.classId &&
                    c.organizationId === u.organizationId &&
                    c.enrollments.has(u.memberId),
            ),
    );
  }
  function enrollmentMember(o: string, m: string) {
    const target = person(o, m);
    if (target.role !== "learner") fail("FORBIDDEN");
    if (target.status !== "active") fail("MEMBER_INACTIVE");
    return target;
  }
  function teacherIdFor(o: string, value: unknown) {
    const t = person(o, text(value, "teacherMemberId"));
    if (t.role !== "teacher") fail("VALIDATION_ERROR", { field: "teacherMemberId" });
    if (t.status !== "active") fail("MEMBER_INACTIVE");
    return t.memberId;
  }
  function membership(o: string, email: string, role: "teacher" | "learner", org: Organization) {
    const same = people.find((p) => p.organizationId === o && p.email === email);
    if (same) fail(same.status === "inactive" ? "MEMBER_INACTIVE" : "ALREADY_MEMBER");
    if (people.some((p) => p.email === email && p.status === "active" && p.organizationId !== o))
      fail("BELONGS_TO_OTHER_ORG");
    if (role === "learner") {
      checkPlan();
      if (seatsUsed(o) >= org.seatLimit) fail("SEAT_LIMIT_REACHED");
    }
    const target: User = {
      organizationId: o,
      memberId: numberId("m"),
      email,
      displayName: null,
      role,
      status: role === "teacher" ? "invited" : "active",
    };
    people.push(target);
    if (role === "teacher")
      invitations.set(`inv-${target.memberId}`, { memberId: target.memberId, state: "valid" });
    const body = { memberId: target.memberId, status: target.status };
    return role === "learner"
        ? { ...body, seatsUsed: seatsUsed(o), seatLimit: org.seatLimit }
        : body;
  }
  function handle(
      method: Method,
      path: string[],
      params: URLSearchParams,
      body: Record<string, unknown>,
  ) {
    const [area, o, collection, c, section, m] = path;
    if (
        area === "organizations" &&
        o === "invitations" &&
        collection === "accept" &&
        path.length === 3 &&
        method === "POST"
    ) {
      const user = actor(true);
      const invite = typeof body.token === "string" ? invitations.get(body.token) : undefined;
      if (!invite) return fail("INVALID_TOKEN");
      if (invite.state === "expired") fail("TOKEN_EXPIRED");
      if (invite.state === "revoked") fail("TOKEN_REVOKED");
      const target = required(people.find((p) => p.memberId === invite.memberId));
      if (user.email !== target.email) fail("INVITE_EMAIL_MISMATCH");
      if (target.status === "inactive") fail("MEMBER_INACTIVE");
      if (
          people.some(
              (p) =>
                  p.email === target.email &&
                  p.organizationId !== target.organizationId &&
                  p.status === "active",
          )
      )
        fail("BELONGS_TO_OTHER_ORG");
      target.status = "active";
      invite.state = "revoked";
      return {
        organizationId: target.organizationId,
        memberId: target.memberId,
        role: target.role,
      };
    }
    const u = actor();
    if (area === "sign-categories" && path.length === 1 && method === "GET")
      return scenario === "empty" ? [] : categories;
    if (area === "organizations") {
      if (o === "me" && path.length === 2 && method === "GET") {
        allow(u, "owner", "teacher");
        const org = company(u.organizationId, u);
        return { ...org, seatsUsed: seatsUsed(org.organizationId), subscriptionActive };
      }
      const org = company(o, u);
      if (
          collection === "teachers" &&
          c === "invitations" &&
          path.length === 4 &&
          method === "POST"
      ) {
        allow(u, "owner");
        return membership(o, cleanEmail(body.email), "teacher", org);
      }
      if (collection === "learners" && path.length === 3 && method === "POST") {
        allow(u, "owner");
        return membership(o, cleanEmail(body.email), "learner", org);
      }
      if (collection === "members") {
        if (path.length === 3 && method === "GET") {
          allow(u, "owner", "teacher");
          const role = params.get("role"),
              status = params.get("status");
          if (role !== null && !["owner", "teacher", "learner"].includes(role))
            fail("VALIDATION_ERROR", { field: "role" });
          if (status !== null && !["invited", "active", "inactive"].includes(status))
            fail("VALIDATION_ERROR", { field: "status" });
          return people
              .filter(
                  (p) =>
                      p.organizationId === o &&
                      (!role || p.role === role) &&
                      (!status || p.status === status),
              )
              .map(memberDto);
        }
        const target = person(o, c);
        allow(u, "owner");
        if (target.role === "owner") fail("FORBIDDEN");
        if (section === "invitation" && path.length === 5 && method === "POST") {
          if (target.status === "inactive") fail("MEMBER_INACTIVE");
          if (target.status !== "invited") fail("ALREADY_MEMBER");
          invitations.forEach((invite) => {
            if (invite.memberId === c) invite.state = "revoked";
          });
          invitations.set(`inv-${c}-${numberId("token")}`, { memberId: c, state: "valid" });
          return { memberId: c };
        }
        const outcome = (status: MemberStatus) => {
          target.status = status;
          return { memberId: c, status, seatsUsed: seatsUsed(o) };
        };
        if (path.length === 4 && method === "DELETE") {
          if (
              target.role === "teacher" &&
              classes.some((item) => item.organizationId === o && item.teacherMemberId === c)
          )
            fail("TEACHER_HAS_CLASSES");
          return outcome("inactive");
        }
        if (section === "reactivate" && path.length === 5 && method === "POST") {
          if (target.status !== "inactive") fail("ALREADY_MEMBER");
          if (
              people.some(
                  (p) => p.email === target.email && p.organizationId !== o && p.status === "active",
              )
          )
            fail("BELONGS_TO_OTHER_ORG");
          if (target.role === "learner") {
            checkPlan();
            if (seatsUsed(o) >= org.seatLimit) fail("SEAT_LIMIT_REACHED");
          }
          return outcome("active");
        }
      }
      if (collection === "classes") {
        if (path.length === 3) {
          allow(u, "owner", "teacher");
          if (method === "GET")
            return classes
                .filter(
                    (item) =>
                        item.organizationId === o &&
                        (u.role === "owner" || item.teacherMemberId === u.memberId) &&
                        (scenario !== "empty" || !item.classId.match(/^c-\d{3}$/)),
                )
                .map(classDto);
          if (method === "POST") {
            const name = text(body.name, "name");
            const teacherMemberId =
                u.role === "teacher"
                    ? u.memberId
                    : body.teacherMemberId === undefined
                        ? null
                        : teacherIdFor(o, body.teacherMemberId);
            const classId = numberId("c");
            classes.push({
              classId,
              organizationId: o,
              name,
              teacherMemberId,
              enrollments: new Set(),
            });
            return { classId, name, teacherMemberId };
          }
        }
        const item = course(o, c);
        if (path.length === 4 && method === "PATCH") {
          allow(u, "owner");
          item.teacherMemberId = teacherIdFor(o, body.teacherMemberId);
          return { classId: c, teacherMemberId: item.teacherMemberId };
        }
        ownClass(u, item);
        if (section === "enrollments") {
          if (path.length === 5 && method === "GET")
            return [...item.enrollments].map((id) => enrollmentDto(person(o, id)));
          if (path.length === 5 && method === "POST") {
            const memberId = text(body.memberId, "memberId");
            enrollmentMember(o, memberId);
            if (item.enrollments.has(memberId)) fail("ALREADY_ENROLLED");
            item.enrollments.add(memberId);
            return { classId: c, memberId };
          }
          if (path.length === 6 && method === "DELETE") {
            if (!item.enrollments.delete(m)) fail("NOT_FOUND");
            return { classId: c, memberId: m };
          }
        }
        if (section === "assignments" && path.length === 5 && method === "POST") {
          allow(u, "teacher");
          checkPlan();
          const categoryId = text(body.categoryId, "categoryId"),
              title = text(body.title, "title");
          required(categories.find((cat) => cat.categoryId === categoryId));
          const pack = snapshot(categoryId) ?? fail("CATEGORY_NOT_ASSIGNABLE");
          const maxAttempts = body.maxAttempts === undefined ? 3 : body.maxAttempts;
          if (
              typeof maxAttempts !== "number" ||
              !Number.isSafeInteger(maxAttempts) ||
              maxAttempts < 1
          )
            return fail("VALIDATION_ERROR", { field: "maxAttempts" });
          const rawDue = body.dueAt === undefined ? null : text(body.dueAt, "dueAt");
          if (
              rawDue !== null &&
              (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(rawDue) ||
                  !Number.isFinite(Date.parse(rawDue)) ||
                  Date.parse(rawDue) <= Date.now())
          )
            fail("VALIDATION_ERROR", { field: "dueAt" });
          const dueAt = rawDue === null ? null : new Date(rawDue).toISOString();
          const assignmentId = numberId("a");
          assignments.push({
            assignmentId,
            classId: c,
            title,
            dueAt,
            maxAttempts,
            assignedAt: new Date().toISOString(),
            audience: new Set(item.enrollments),
            attempts: new Map(),
            ...pack,
          });
          return { assignmentId, totalItems: pack.questions.length, maxAttempts };
        }
        if (section === "results" && path.length === 5 && method === "GET") {
          return classAssignments(c).map((a): ClassResult => ({
            assignmentId: a.assignmentId,
            title: a.title,
            dueAt: a.dueAt,
            maxAttempts: a.maxAttempts,
            learners: [...a.audience]
                .filter((id) => item.enrollments.has(id))
                .map((memberId) => {
                  const { email, displayName } = person(o, memberId),
                      entries = history(a, memberId);
                  return {
                    memberId,
                    email,
                    displayName,
                    status: learnerStatus(a, memberId),
                    bestScore: entries[entries.length - 1]?.bestScore ?? null,
                    total: a.questions.length,
                    attemptsUsed: entries.length,
                  };
                }),
          }));
        }
      }
      if (collection === "progress" && path.length === 3 && method === "GET") {
        allow(u, "owner");
        const raw = params.get("days");
        if (raw !== "7" && raw !== "30") return fail("VALIDATION_ERROR", { field: "days" });
        const days = Number(raw) as 7 | 30,
            now = Date.now(),
            since = now - days * 86400000;
        const rows = classes
            .filter((item) => item.organizationId === o)
            .map((item) => ({
              classId: item.classId,
              name: item.name,
              teacher: classTeacher(item),
              ...counts(
                  classAssignments(item.classId).filter(
                      (a) => Date.parse(a.assignedAt) >= since && Date.parse(a.assignedAt) <= now,
                  ),
                  since,
                  now,
              ),
            }));
        const assignedCount = rows.reduce((n, row) => n + row.assignedCount, 0),
            completedCount = rows.reduce((n, row) => n + row.completedCount, 0);
        return {
          days,
          from: new Date(since).toISOString(),
          to: new Date(now).toISOString(),
          assignedCount,
          completedCount,
          completionRate: assignedCount ? completedCount / assignedCount : 0,
          classes: rows,
        } satisfies Progress;
      }
    }
    if (area === "me") {
      const classId = params.get("classId");
      // Resolve tenant scope before role checks for resource-specific requests.
      if (o === "assignments" && collection) {
        const a = required(
            assignments.find(
                (item) =>
                    item.assignmentId === collection &&
                    classes.some(
                        (k) => k.classId === item.classId && k.organizationId === u.organizationId,
                    ),
            ),
        );
        allow(u, "learner");
        learnerClass(u, a.classId);
        if (!a.audience.has(u.memberId)) fail("NOT_FOUND");
        const entries = history(a, u.memberId),
            attemptsUsed = entries.length;
        if (path.length === 3 && method === "GET") {
          if (!attemptsUsed && !expired(a)) checkPlan();
          return {
            assignmentId: a.assignmentId,
            questions: a.questions,
            attemptsUsed,
            maxAttempts: a.maxAttempts,
            canRetry: subscriptionActive && !expired(a) && attemptsUsed < a.maxAttempts,
          };
        }
        if (c === "submission" && path.length === 4 && method === "POST") {
          const { attemptNo, answers } = body as Partial<SubmissionInput>;
          if (typeof attemptNo !== "number" || !Number.isSafeInteger(attemptNo) || attemptNo < 1)
            return fail("VALIDATION_ERROR", { field: "attemptNo" });
          if (entries.some((s) => s.attemptNo === attemptNo)) fail("CONFLICT");
          if (attemptsUsed >= a.maxAttempts)
            fail("ATTEMPT_LIMIT_REACHED", { attemptsUsed, maxAttempts: a.maxAttempts });
          if (expired(a)) fail("ASSIGNMENT_CLOSED");
          checkPlan();
          if (attemptNo !== attemptsUsed + 1) fail("VALIDATION_ERROR", { field: "attemptNo" });
          if (
              !Array.isArray(answers) ||
              answers.length !== a.questions.length ||
              new Set(answers.map((x) => x?.itemId)).size !== a.questions.length ||
              !answers.every(
                  (x) =>
                      x &&
                      a.questions.some(
                          (q) =>
                              q.itemId === x.itemId &&
                              q.options.some((opt) => opt.signId === x.selectedSignId),
                      ),
              )
          )
            return fail("VALIDATION_ERROR", { field: "answers" });
          const score = answers.reduce(
              (n, x) => n + Number(a.answerKey[x.itemId] === x.selectedSignId),
              0,
          );
          const submitted = {
            attemptNo,
            score,
            bestScore: Math.max(score, entries[entries.length - 1]?.bestScore ?? 0),
            total: a.questions.length,
            attemptsLeft: a.maxAttempts - attemptNo,
            completedAt: new Date().toISOString(),
          };
          a.attempts.set(u.memberId, [...entries, submitted]);
          return submitted;
        }
      }
      if (classId !== null && o === "assignments") course(u.organizationId, classId);
      allow(u, "learner");
      if (path.length === 2 && method === "GET") {
        if (o === "classes")
          return scenario === "empty"
              ? []
              : classes
                  .filter(
                      (k) => k.organizationId === u.organizationId && k.enrollments.has(u.memberId),
                  )
                  .map((k) => {
                    const t = classTeacher(k);
                    return {
                      classId: k.classId,
                      name: k.name,
                      teacher: t ? { email: t.email, displayName: t.displayName } : null,
                      assignmentCount: availableAssignments(u).filter((a) => a.classId === k.classId)
                          .length,
                    };
                  });
        if (o === "assignments") {
          if (classId !== null) learnerClass(u, classId);
          return availableAssignments(u)
              .filter((a) => classId === null || a.classId === classId)
              .map((a) => {
                const entries = history(a, u.memberId);
                return {
                  assignmentId: a.assignmentId,
                  classId: a.classId,
                  title: a.title,
                  dueAt: a.dueAt,
                  status: learnerStatus(a, u.memberId),
                  attemptsUsed: entries.length,
                  maxAttempts: a.maxAttempts,
                  bestScore: entries[entries.length - 1]?.bestScore ?? null,
                };
              });
        }
        if (o === "results")
          return scenario === "empty"
              ? []
              : availableAssignments(u).flatMap((a) => {
                const entries = history(a, u.memberId);
                const last = entries[entries.length - 1];
                return last
                    ? [
                      {
                        assignmentId: a.assignmentId,
                        title: a.title,
                        bestScore: last.bestScore,
                        total: last.total,
                        attemptsUsed: entries.length,
                        completedAt: entries[0].completedAt,
                      },
                    ]
                    : [];
              });
      }
    }
    return fail("NOT_FOUND");
  }
  return async function request<T>(
      method: Method,
      path: string,
      body?: unknown,
  ): Promise<SuccessEnvelope<T>> {
    await pause();
    const meta = { requestId: crypto.randomUUID(), timestamp: new Date().toISOString() };
    try {
      if (scenario === "session-expired") fail("TOKEN_EXPIRED");
      if (!navigator.onLine) throw new TransportError("network");
      if (scenario === "error" && (!mutationFault || (method !== "GET" && failMutation))) {
        failMutation = false;
        throw new TransportError(500);
      }
      const url = new URL(path, "https://signbridge.vn");
      if (!url.pathname.startsWith(`${API_BASE}/`)) fail("NOT_FOUND");
      if (body !== undefined && (body === null || typeof body !== "object" || Array.isArray(body)))
        fail("VALIDATION_ERROR");
      const data = handle(
          method,
          url.pathname
              .slice(API_BASE.length + 1)
              .split("/")
              .map(decodeURIComponent),
          url.searchParams,
          (body ?? {}) as Record<string, unknown>,
      );
      return { data: structuredClone(data) as T, meta };
    } catch (e) {
      if (e instanceof ApiError) throw new ApiError(e.code, e.details, meta);
      throw e;
    }
  };
}
export function createApi(user: User | null, scenario: Scenario, mutationFault = false) {
  return createR04Client(createMockTransport(user, scenario, mutationFault));
}
// Sign-in belongs to the prototype, not to the R04 endpoint catalog.
export async function loginDemo(email: string, password: string) {
  if (import.meta.env.MODE !== "test") await new Promise((resolve) => setTimeout(resolve, 350));
  if (!navigator.onLine) throw new TransportError("network");
  return password === demoPassword
      ? (people.find((p) => p.email === email.trim().toLowerCase()) ?? null)
      : null;
}