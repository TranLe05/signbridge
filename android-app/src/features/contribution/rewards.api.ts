
import {
  AuthExpiredError,
  ensureAuthSession,
  recoverAuthSessionAfter401,
} from '../auth/auth.service'

export interface RewardHistoryItem {
  id: string
  delta: number
  reason: string
  createdAt: string
}

export interface RewardBalance {
  points: number
  redeemCost: number
  rewardProDays: number
  rewardProUntil: string | null
  history: RewardHistoryItem[]
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value)
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' &&
    Number.isFinite(Date.parse(value))
}

function isHistoryItem(
  value: unknown,
): value is RewardHistoryItem {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    isInteger(value.delta) &&
    typeof value.reason === 'string' &&
    isDate(value.createdAt)
}

function isRewardBalance(
  value: unknown,
): value is RewardBalance {
  return isRecord(value) &&
    isInteger(value.points) &&
    value.points >= 0 &&
    isInteger(value.redeemCost) &&
    value.redeemCost > 0 &&
    isInteger(value.rewardProDays) &&
    value.rewardProDays > 0 &&
    (
      value.rewardProUntil === null ||
      isDate(value.rewardProUntil)
    ) &&
    Array.isArray(value.history) &&
    value.history.every(isHistoryItem)
}

export async function fetchRewardBalance(
  signal?: AbortSignal,
): Promise<RewardBalance> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  if (signal?.aborted) {
    throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
  }

  const controller = new AbortController()
  const abort = () => controller.abort()
  let timedOut = false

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

    const url =
      `${baseUrl.replace(/\/+$/, '')}/rewards/balance`

    const send = (tokenType: string, token: string) =>
      fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `${tokenType} ${token}`,
        },
        cache: 'no-store',
        signal: controller.signal,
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
      throw new Error('Không có quyền xem điểm thưởng.')
    }

    if (response.status === 429) {
      throw new Error(
        'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau.',
      )
    }

    if (!response.ok) {
      throw new Error(
        `Không tải được điểm thưởng (${response.status}).`,
      )
    }

    const body: unknown = await response.json()

    if (
      !isRecord(body) ||
      !isRewardBalance(body.data)
    ) {
      throw new Error('Dữ liệu điểm thưởng không hợp lệ.')
    }

    return body.data
  } catch (error) {
    if (signal?.aborted) {
      throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
    }

    if (timedOut) {
      throw new Error('Máy chủ phản hồi quá lâu.', { cause: error })
    }

    if (error instanceof SyntaxError) {
      throw new Error('Phản hồi JSON không hợp lệ.', { cause: error })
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
