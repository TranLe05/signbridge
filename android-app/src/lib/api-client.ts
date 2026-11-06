import { AuthExpiredError, ensureAuthSession, recoverAuthSessionAfter401 } from '../features/auth/auth.service'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) { super(message); this.name = 'ApiError'; this.status = status; this.code = code }
}
export function isRecord(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value) }
export function mediaUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Chưa có địa chỉ tài nguyên.')
  const url = new URL(value)
  if (url.username || url.password || !(url.protocol === 'https:' || url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('Địa chỉ tài nguyên không được hỗ trợ.')
  return url.href
}
export async function apiEnvelope(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal; idempotencyKey?: string; authenticated?: boolean } = {}) {
  const { method = 'GET', body, signal, idempotencyKey, authenticated = true } = options
  const base = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '')
  if (!base) throw new Error('Chưa cấu hình địa chỉ API.')
  let session = authenticated ? await ensureAuthSession() : null
  const send = () => fetch(base + path, {
    method, cache: 'no-store', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
    headers: { Accept: 'application/json', ...(session ? { Authorization: `${session.tokenType} ${session.accessToken}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  let response = await send()
  if (response.status === 401 && session && method === 'GET') { session = await recoverAuthSessionAfter401(session.accessToken); response = await send() }
  if (response.status === 401) throw new AuthExpiredError()
  const value: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = isRecord(value) && isRecord(value.error) ? value.error : null
    const messages: Record<number, string> = { 403: 'Bạn chưa có quyền thực hiện thao tác này.', 404: 'Nội dung hoặc dịch vụ chưa có trên máy chủ.', 409: 'Dữ liệu đã thay đổi. Hãy tải lại để kiểm tra.', 422: 'Thông tin gửi lên chưa hợp lệ.', 429: 'Bạn thao tác quá nhanh. Hãy thử lại sau.' }
    throw new ApiError(response.status, typeof detail?.code === 'string' ? detail.code : 'API_ERROR', messages[response.status] ?? 'Dịch vụ chưa xử lý được yêu cầu. Vui lòng thử lại.')
  }
  if (!isRecord(value) || !('data' in value)) throw new Error('Phản hồi máy chủ không hợp lệ.')
  return value
}
export async function apiRequest<T>(path: string, options: Parameters<typeof apiEnvelope>[1] = {}): Promise<T> {
  return (await apiEnvelope(path, options)).data as T
}
