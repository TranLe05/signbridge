
import {
  AuthExpiredError,
  ensureAuthSession,
  recoverAuthSessionAfter401,
} from '../auth/auth.service'

export type ApiContributionStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'

export type ApiContributionLifecycle =
  | 'draft'
  | 'uploaded'
  | 'in_review'
  | 'accepted'
  | 'rejected'

export interface ApiContributionItem {
  id: string
  signId: string
  status: ApiContributionStatus
  lifecycleStatus: ApiContributionLifecycle
  hasMedia: boolean
  createdAt: string
}

export interface ApiContributionHistory {
  items: ApiContributionItem[]
  page: number
  pageSize: number
  totalItems: number
  totalPages: number
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonnegativeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0
  )
}

function isContribution(
  value: unknown,
): value is ApiContributionItem {
  if (!isRecord(value)) return false

  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.signId === 'string' &&
    value.signId.length > 0 &&
    (
      value.status === 'pending' ||
      value.status === 'accepted' ||
      value.status === 'rejected'
    ) &&
    (
      value.lifecycleStatus === 'draft' ||
      value.lifecycleStatus === 'uploaded' ||
      value.lifecycleStatus === 'in_review' ||
      value.lifecycleStatus === 'accepted' ||
      value.lifecycleStatus === 'rejected'
    ) &&
    typeof value.hasMedia === 'boolean' &&
    typeof value.createdAt === 'string' &&
    Number.isFinite(Date.parse(value.createdAt))
  )
}

export async function fetchContributionHistory(
  page = 1,
  pageSize = 20,
  signal?: AbortSignal,
): Promise<ApiContributionHistory> {
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  ) {
    throw new Error('Thông số phân trang không hợp lệ.')
  }

  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  if (signal?.aborted) {
    throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
  }

  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })

  const url =
    `${baseUrl.replace(/\/+$/, '')}/contributions?${params}`

  const controller = new AbortController()
  let timedOut = false

  const abort = () => controller.abort()

  signal?.addEventListener('abort', abort, { once: true })

  if (signal?.aborted) abort()

  const timer = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, 15000)

  try {
    const session = await ensureAuthSession()

    if (controller.signal.aborted) {
      throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
    }

    const send = (tokenType: string, token: string) =>
      fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `${tokenType} ${token}`,
        },
        signal: controller.signal,
        cache: 'no-store',
      })

    let response = await send(
      session.tokenType,
      session.accessToken,
    )

    if (response.status === 401) {
      const renewed = await recoverAuthSessionAfter401(
        session.accessToken,
      )

      if (controller.signal.aborted) {
        throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
      }

      response = await send(
        renewed.tokenType,
        renewed.accessToken,
      )

      if (response.status === 401) {
        throw new AuthExpiredError()
      }
    }

    if (response.status === 403) {
      throw new Error('Không có quyền xem lịch sử đóng góp.')
    }

    if (!response.ok) {
      throw new Error(
        `Không tải được lịch sử đóng góp (${response.status}).`,
      )
    }

    const body: unknown = await response.json()

    if (
      !isRecord(body) ||
      !isRecord(body.data) ||
      !Array.isArray(body.data.items) ||
      !body.data.items.every(isContribution) ||
      !isRecord(body.meta) ||
      !isNonnegativeInteger(body.meta.page) ||
      body.meta.page < 1 ||
      !isNonnegativeInteger(body.meta.pageSize) ||
      body.meta.pageSize < 1 ||
      !isNonnegativeInteger(body.meta.totalItems) ||
      !isNonnegativeInteger(body.meta.totalPages)
    ) {
      throw new Error(
        'Dữ liệu lịch sử từ Backend không hợp lệ.',
      )
    }

    return {
      items: body.data.items,
      page: body.meta.page,
      pageSize: body.meta.pageSize,
      totalItems: body.meta.totalItems,
      totalPages: body.meta.totalPages,
    }
  } catch (error) {
    if (signal?.aborted) {
      throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
    }

    if (timedOut) {
      throw new Error('Máy chủ phản hồi quá lâu.', { cause: error })
    }

    if (error instanceof TypeError) {
      throw new Error(
        'Không kết nối được máy chủ. Kiểm tra mạng.',
        { cause: error },
      )
    }

    throw error
  } finally {
    window.clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}
