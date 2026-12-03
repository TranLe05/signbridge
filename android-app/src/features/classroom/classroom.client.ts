import type {
    AssignInput,
    AssignmentDetail,
    Category,
    ClassInput,
    ClassResult,
    ClassSummary,
    CreatedAssignment,
    Enrollment,
    LearnerAssignment,
    LearnerClass,
    LearnerResult,
    Member,
    MemberStatus,
    Organization,
    Progress,
    ResponseMeta,
    Role,
    Submission,
    SubmissionInput,
    SuccessEnvelope,
} from "./classroom.types";
import { errorMessages, errorStatuses, type ErrorCode } from "./classroom.error-messages";

export const API_BASE = "/api/v1";

export type ErrorDetails = {
    reason?: "CLASS_OWNER" | "ACCOUNT_INVITED" | "ACCOUNT_INACTIVE";
    field?: string;
    attemptsUsed?: number;
    maxAttempts?: number;
};

export interface ErrorEnvelope {
    error: { code: ErrorCode; message: string; details: ErrorDetails };
    meta: ResponseMeta;
}

export class ApiError extends Error {
    readonly code: ErrorCode;
    readonly details: ErrorDetails;
    readonly status: number;
    readonly body: ErrorEnvelope;

    constructor(
        code: ErrorCode,
        details: ErrorDetails = {},
        meta: ResponseMeta = { requestId: crypto.randomUUID(), timestamp: new Date().toISOString() },
    ) {
        super(errorMessages[code]);
        this.name = "ApiError";
        this.code = code;
        this.details = details;
        this.status = errorStatuses[code];
        this.body = { error: { code, message: this.message, details }, meta };
    }
}

export class TransportError extends Error {
    readonly status: number | "network";

    constructor(status: number | "network") {
        super("Không thể kết nối tới máy chủ. Vui lòng thử lại.");
        this.name = "TransportError";
        this.status = status;
    }
}

export const errorCode = (e: unknown) => (e instanceof ApiError ? e.code : undefined);
export const isSessionError = (e: unknown) => {
    const code = errorCode(e);
    return code === "UNAUTHORIZED" || code === "TOKEN_EXPIRED" || code === "TOKEN_REVOKED";
};
export const errorText = (e: unknown) =>
    e instanceof ApiError
        ? errorMessages[e.code]
        : "Không thể kết nối tới máy chủ. Vui lòng thử lại.";

export type Method = "GET" | "POST" | "PATCH" | "DELETE";
export type Transport = <T>(
    method: Method,
    path: string,
    body?: unknown,
) => Promise<SuccessEnvelope<T>>;

const query = (record: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(record))
        if (value !== undefined) params.set(key, value);
    return params.size ? `?${params}` : "";
};
const org = (o: string) => `/organizations/${encodeURIComponent(o)}`;
const member = (o: string, m: string) => `${org(o)}/members/${encodeURIComponent(m)}`;
const classroom = (o: string, c: string) => `${org(o)}/classes/${encodeURIComponent(c)}`;

export function createR04Client(request: Transport) {
    const call = async <T>(method: Method, path: string, body?: unknown) =>
        (await request<T>(method, `${API_BASE}${path}`, body)).data;
    return {
        getOrganization: () => call<Organization>("GET", "/organizations/me"),
        inviteTeacher: (o: string, input: { email: string }) =>
            call<Pick<Member, "memberId" | "status">>("POST", `${org(o)}/teachers/invitations`, input),
        addLearner: (o: string, input: { email: string }) =>
            call<Pick<Member, "memberId" | "status"> & Pick<Organization, "seatsUsed" | "seatLimit">>(
                "POST",
                `${org(o)}/learners`,
                input,
            ),
        resendInvitation: (o: string, m: string) =>
            call<{ memberId: string }>("POST", `${member(o, m)}/invitation`),
        acceptInvitation: (input: { token: string }) =>
            call<{ organizationId: string; memberId: string; role: Role }>(
                "POST",
                "/organizations/invitations/accept",
                input,
            ),
        listMembers: (o: string, filters: { role?: Role; status?: MemberStatus } = {}) =>
            call<Member[]>("GET", `${org(o)}/members${query(filters)}`),
        deleteMember: (o: string, m: string) =>
            call<Pick<Member, "memberId" | "status"> & { seatsUsed: number }>("DELETE", member(o, m)),
        reactivateMember: (o: string, m: string) =>
            call<Pick<Member, "memberId" | "status"> & { seatsUsed: number }>(
                "POST",
                `${member(o, m)}/reactivate`,
            ),
        listClasses: (o: string) => call<ClassSummary[]>("GET", `${org(o)}/classes`),
        createClass: (o: string, input: ClassInput) =>
            call<{ classId: string; name: string; teacherMemberId: string | null }>(
                "POST",
                `${org(o)}/classes`,
                input,
            ),
        setClassTeacher: (o: string, c: string, input: { teacherMemberId: string }) =>
            call<{ classId: string; teacherMemberId: string }>("PATCH", classroom(o, c), input),
        listEnrollments: (o: string, c: string) =>
            call<Enrollment[]>("GET", `${classroom(o, c)}/enrollments`),
        addEnrollment: (o: string, c: string, input: { memberId: string }) =>
            call<{ classId: string; memberId: string }>("POST", `${classroom(o, c)}/enrollments`, input),
        deleteEnrollment: (o: string, c: string, m: string) =>
            call<{ classId: string; memberId: string }>(
                "DELETE",
                `${classroom(o, c)}/enrollments/${encodeURIComponent(m)}`,
            ),
        createAssignment: (o: string, c: string, input: AssignInput) =>
            call<CreatedAssignment>("POST", `${classroom(o, c)}/assignments`, input),
        getClassResults: (o: string, c: string) =>
            call<ClassResult[]>("GET", `${classroom(o, c)}/results`),
        getProgress: (o: string, days: 7 | 30) =>
            call<Progress>("GET", `${org(o)}/progress${query({ days: String(days) })}`),
        listCategories: () => call<Category[]>("GET", "/sign-categories"),
        listMyClasses: () => call<LearnerClass[]>("GET", "/me/classes"),
        listMyAssignments: (classId?: string) =>
            call<LearnerAssignment[]>("GET", `/me/assignments${query({ classId })}`),
        getMyAssignment: (a: string) =>
            call<AssignmentDetail>("GET", `/me/assignments/${encodeURIComponent(a)}`),
        submitAssignment: (a: string, input: SubmissionInput) =>
            call<Submission>("POST", `/me/assignments/${encodeURIComponent(a)}/submission`, input),
        listMyResults: () => call<LearnerResult[]>("GET", "/me/results"),
    };
}
export type R04Client = ReturnType<typeof createR04Client>;