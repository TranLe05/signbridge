import { ensureAuthSession, AuthExpiredError, recoverAuthSessionAfter401 } from '../auth/auth.service'

export interface SubscriptionPlan {
  id: string; amount: number | null; days: number
  accountType: 'personal' | 'business'; billingCycle: 'monthly' | 'yearly'; available: boolean
}
export interface PaymentStatus {
  orderId: string; status: 'pending' | 'success' | 'failed'; planId: string; amount: number
  paidProUntil: string | null
}
async function request<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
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
  if (response.status === 409) throw new Error('Gói chưa mở bán hoặc chưa được cấu hình giá.')
  if (!response.ok) throw new Error(`Chưa xử lý được yêu cầu gói (${response.status}).`)
  const value: unknown = await response.json()
  if (!value || typeof value !== 'object' || !('data' in value)) throw new Error('Phản hồi gói không hợp lệ.')
  return value.data as T
}
export async function getSubscriptionPlans(signal: AbortSignal): Promise<SubscriptionPlan[]> {
  const rows = await request<SubscriptionPlan[]>('/payment/plans', 'GET', undefined, signal)
  if (!Array.isArray(rows) || !rows.every(row => row && typeof row.id === 'string'
    && ['personal', 'business'].includes(row.accountType) && ['monthly', 'yearly'].includes(row.billingCycle)
    && (row.amount === null || Number.isSafeInteger(row.amount) && row.amount > 0)
    && typeof row.available === 'boolean' && Number.isSafeInteger(row.days) && row.days > 0)) {
    throw new Error('Danh sách gói không hợp lệ.')
  }
  return rows
}
export const saveAccountPreferences = (body: { accountType: 'personal' | 'business'; billingCycle: 'monthly' | 'yearly'; organizationName: string | null }) =>
  request('/me', 'PATCH', body)
export async function createSubscriptionPayment(planId: string) {
  const data = await request<{ paymentUrl: string; orderId: string }>('/payment/create', 'POST', { planId })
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
