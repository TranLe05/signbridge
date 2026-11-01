import { AuthExpiredError, ensureAuthSession, recoverAuthSessionAfter401 } from '../auth/auth.service'

export interface DataSummary {
  uploaded: number
  qaAccepted: number
  trainingEligible: number
  commercialUseEligible: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function parseDataSummary(value: unknown): DataSummary {
  if (!isRecord(value) || !isCount(value.uploaded) || !isCount(value.qaAccepted) ||
    !isCount(value.trainingEligible) || !isCount(value.commercialUseEligible) ||
    value.qaAccepted > value.uploaded || value.trainingEligible > value.qaAccepted ||
    value.commercialUseEligible > value.trainingEligible) {
    throw new Error('Dữ liệu thống kê trả về không hợp lệ.')
  }
  return { uploaded: value.uploaded, qaAccepted: value.qaAccepted,
    trainingEligible: value.trainingEligible, commercialUseEligible: value.commercialUseEligible }
}

export async function fetchDataSummary(signal: AbortSignal): Promise<DataSummary> {
  const base = import.meta.env.VITE_API_BASE_URL?.trim()
  if (!base) throw new Error('Chưa cấu hình địa chỉ máy chủ.')
  if (signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, 15_000)
  try {
    let session = await ensureAuthSession()
    if (controller.signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
    const send = () => fetch(`${base.replace(/\/+$/, '')}/me/data-summary`, {
      method: 'GET', cache: 'no-store', signal: controller.signal,
      headers: { Accept: 'application/json', Authorization: `${session.tokenType} ${session.accessToken}` },
    })
    let response = await send()
    if (response.status === 401) {
      session = await recoverAuthSessionAfter401(session.accessToken)
      if (controller.signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
      response = await send()
    }
    if (response.status === 401) throw new AuthExpiredError()
    if (response.status === 403) throw new Error('Tài khoản không có quyền xem thống kê dữ liệu.')
    if (response.status === 404) throw new Error('Thống kê dữ liệu hiện chưa khả dụng.')
    if (response.status === 429) throw new Error('Bạn thao tác quá nhiều lần. Vui lòng đợi rồi thử lại.')
    if (!response.ok) throw new Error('Không tải được thống kê dữ liệu. Vui lòng thử lại.')
    const body: unknown = await response.json()
    if (controller.signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
    return parseDataSummary(isRecord(body) ? body.data : null)
  } catch (error) {
    if (signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
    if (timedOut) throw new Error('Máy chủ phản hồi quá lâu. Vui lòng thử lại.', { cause: error })
    if (error instanceof TypeError) throw new Error('Không kết nối được máy chủ. Vui lòng kiểm tra mạng.', { cause: error })
    if (error instanceof SyntaxError) throw new Error('Dữ liệu thống kê trả về không hợp lệ.', { cause: error })
    throw error
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}
