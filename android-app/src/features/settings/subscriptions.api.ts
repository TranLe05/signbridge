import { apiRequest, isRecord } from '../../lib/api-client'
import { ensureAuthSession, AuthExpiredError, recoverAuthSessionAfter401 } from '../auth/auth.service'

export interface SubscriptionPlan {
  id: string; kind: 'individual' | 'organization'; label: string
  amount: number; days: number; seatLimit: number | null; selfServe: boolean
}
export interface MyOrganization {
  id: string; name: string; role: string; joinCode: string | null
  planId: string | null; seatLimit: number | null; seatsUsed: number
}
export interface PaymentStatus {
  orderId: string; status: 'pending' | 'success' | 'failed'; planId: string; amount: number
  paidProUntil: string | null
}
async function request<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal, allowNotFound = false): Promise<T> {
  let session = await ensureAuthSession()
  const base = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '')
  if (!base) throw new Error('Chưa cấu hình địa chỉ API.')
  const send = () => fetch(`${base}${path}`, { method,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
    cache: 'no-store', headers: { Accept: 'application/json', Authorization: `${session.tokenType} ${session.accessToken}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body) })
  let response = await send()
  if (response.status === 401 && method === 'GET') {
    session = await recoverAuthSessionAfter401(session.accessToken)
    response = await send()
  }
  if (response.status === 401) throw new AuthExpiredError()
  if (response.status === 404) {
    // The BE deliberately uses 404 for no membership. A generic route 404
    // means the organization API has not been deployed, not an empty account.
    if (allowNotFound) {
      const error: unknown = await response.clone().json().catch(() => null)
      if (error && typeof error === 'object' && 'error' in error) {
        const detail = error.error
        if (detail && typeof detail === 'object' && 'message' in detail
          && detail.message === 'You do not belong to any active organization') return null as T
      }
    }
    throw new Error('Dịch vụ gói này chưa sẵn sàng. Vui lòng quay lại sau.')
  }
  if (response.status === 403) throw new Error('Bạn không có quyền thực hiện thao tác này, hoặc gói được bán qua hợp đồng.')
  if (response.status === 409) throw new Error('Tổ chức đã tồn tại hoặc gói thí điểm đã được sử dụng. Hãy tải lại để kiểm tra.')
  if (response.status === 422) throw new Error('Thông tin gói hoặc tổ chức chưa hợp lệ. Vui lòng kiểm tra lại.')
  if (!response.ok) throw new Error(`Chưa xử lý được yêu cầu gói (${response.status}).`)
  const value: unknown = await response.json()
  if (!value || typeof value !== 'object' || !('data' in value)) throw new Error('Phản hồi gói không hợp lệ.')
  return value.data as T
}
export function parseSubscriptionPlans(rows: unknown): SubscriptionPlan[] {
  if (!Array.isArray(rows) || !rows.every(row => row && typeof row.id === 'string'
    && ['individual', 'organization'].includes(row.kind) && typeof row.label === 'string'
    && Number.isSafeInteger(row.amount) && row.amount > 0 && Number.isSafeInteger(row.days) && row.days > 0
    && (row.seatLimit === null || Number.isSafeInteger(row.seatLimit) && row.seatLimit > 0)
    && typeof row.selfServe === 'boolean')) throw new Error('Danh sách gói không hợp lệ.')
  return rows
}
export async function getSubscriptionPlans(signal: AbortSignal): Promise<SubscriptionPlan[]> {
  return parseSubscriptionPlans(await request<unknown>('/payment/plans', 'GET', undefined, signal))
}
export async function getMyOrganization(signal: AbortSignal): Promise<MyOrganization | null> {
  const row = await request<MyOrganization | null>('/organizations/me', 'GET', undefined, signal, true)
  if (row === null) return null
  if (!row || typeof row.id !== 'string' || typeof row.name !== 'string' || typeof row.role !== 'string'
    || !(row.joinCode === null || typeof row.joinCode === 'string')
    || !(row.planId === null || typeof row.planId === 'string')
    || !(row.seatLimit === null || Number.isSafeInteger(row.seatLimit) && row.seatLimit > 0)
    || !Number.isSafeInteger(row.seatsUsed) || row.seatsUsed < 0) throw new Error('Thông tin tổ chức không hợp lệ.')
  return row
}
export async function createOrganization(name: string) {
  const data = await request<{ id: string }>('/organizations', 'POST', { name: name.trim() })
  if (!data || typeof data.id !== 'string') throw new Error('Chưa xác nhận được tổ chức đã tạo. Hãy tải lại trước khi thử lại.')
  return data
}
export async function createSubscriptionPayment(planId: string, organizationId?: string) {
  const data = await request<{ paymentUrl: string; orderId: string }>('/payment/create', 'POST',
    { planId, ...(organizationId ? { organizationId } : {}) })
  const url = new URL(data.paymentUrl)
  if (url.protocol !== 'https:' || !['sandbox.vnpayment.vn', 'pay.vnpay.vn'].includes(url.hostname) || typeof data.orderId !== 'string') {
    throw new Error('Địa chỉ thanh toán không hợp lệ.')
  }
  return data
}
export async function getPaymentStatus(orderId: string, signal: AbortSignal): Promise<PaymentStatus> {
  const row = await request<PaymentStatus>(`/payment/status/${encodeURIComponent(orderId)}`, 'GET', undefined, signal)
  if (!row || row.orderId !== orderId || !['pending', 'success', 'failed'].includes(row.status)
    || typeof row.planId !== 'string' || !Number.isSafeInteger(row.amount)
    || (row.paidProUntil !== null && (typeof row.paidProUntil !== 'string' || !Number.isFinite(Date.parse(row.paidProUntil))))) {
    throw new Error('Trạng thái đơn hàng không hợp lệ.')
  }
  return row
}

export interface OrganizationMember {
  memberId: string
  displayName: string | null
  email: string
  role: string
  status: string | null
}
export async function joinOrganization(joinCode: string) {
  return apiRequest<{ organizationId: string }>('/organizations/join', { method: 'POST', body: { joinCode: joinCode.trim() } })
}
export async function listOrganizationMembers(organizationId: string, signal: AbortSignal): Promise<OrganizationMember[]> {
  const rows = await apiRequest<unknown>(`/organizations/${encodeURIComponent(organizationId)}/members`, { signal })
  if (!Array.isArray(rows)) throw new Error('Danh sách thành viên không hợp lệ.')
  return rows.map(row => {
    if (!isRecord(row)) throw new Error('Thông tin thành viên không hợp lệ.')
    // The legacy endpoint keys both list entries and removal by userId.
    const memberId = row.memberId ?? row.userId
    if (typeof memberId !== 'string' || !memberId || typeof row.email !== 'string' ||
        typeof row.role !== 'string' || !(row.displayName == null || typeof row.displayName === 'string') ||
        !(row.status == null || typeof row.status === 'string')) {
      throw new Error('Thông tin thành viên không hợp lệ.')
    }
    return { memberId, email: row.email, role: row.role, displayName: row.displayName ?? null, status: row.status ?? null }
  })
}

export async function inviteOrganizationTeacher(organizationId: string, email: string) {
  const result = await apiRequest<unknown>(`/organizations/${encodeURIComponent(organizationId)}/teachers/invitations`, {
    method: 'POST', body: { email },
  })
  if (!isRecord(result) || typeof result.memberId !== 'string' || !result.memberId || result.status !== 'invited') {
    throw new Error('Chưa xác nhận được lời mời. Hãy tải lại danh sách trước khi thử lại.')
  }
}
export async function removeOrganizationMember(organizationId: string, memberId: string) {
  return apiRequest(`/organizations/${encodeURIComponent(organizationId)}/members/${encodeURIComponent(memberId)}`, { method: 'DELETE' })
}
