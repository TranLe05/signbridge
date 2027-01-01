import { apiEnvelope, ApiError as HttpError, isRecord } from "../../lib/api-client";
import { AuthExpiredError } from "../auth/auth.service";
import { API_BASE, ApiError, TransportError, type Transport } from "./classroom.client";
import { errorMessages, type ErrorCode } from "./classroom.error-messages";

type Row = Record<string, unknown>;

/** Gọi API thật và đổi dữ liệu về đúng kiểu mà màn hình giáo viên/học viên đang dùng. */
export const httpTransport: Transport = async <T>(method: string, path: string, body?: unknown) => {
    const route = path.slice(API_BASE.length); // VITE_API_BASE_URL đã có /api/v1
    const send = async (url: string, verb = "GET", payload?: unknown) => {
        try {
            return await apiEnvelope(url, { method: verb, body: payload });
        } catch (error) {
            if (error instanceof AuthExpiredError) throw new ApiError("UNAUTHORIZED");
            if (error instanceof HttpError) {
                if (error.code in errorMessages) throw new ApiError(error.code as ErrorCode);
                throw new TransportError(error.status);
            }
            throw new TransportError("network");
        }
    };
    const envelope = await send(route === "/sign-categories" ? "/categories" : route, method, body);
    let data: unknown = envelope.data;

    if (route === "/organizations/me") {
        const org = data as Row;
        data = {
            organizationId: org.id,
            name: org.name,
            seatLimit: org.seatLimit ?? 0,
            seatsUsed: org.seatsUsed,
            subscriptionActive: org.planId != null,
        };
    } else if (route === "/sign-categories") {
        data = await Promise.all((data as Row[]).map(async (category) => {
            const signs = await send(`/signs?category=${encodeURIComponent(String(category.slug))}&pageSize=1`);
            const meta = isRecord(signs) && isRecord(signs.meta) ? signs.meta : {};
            return { categoryId: category.id, name: category.name, signCount: Number(meta.totalItems ?? 0) };
        }));
    } else if (method === "GET" && /\/classes\/[^/]+\/results$/.test(route)) {
        data = (data as Row).assignments;
    }
    return { ...envelope, data: data as T } as unknown as { data: T; meta: { requestId: string; timestamp: string } };
};
