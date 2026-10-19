
import {
  AuthExpiredError,
  ensureAuthSession,
} from '../auth/auth.service'

export interface RewardRedeemReceipt {
  message: string
  rewardProUntil: string
  remainingPoints: number
}

export class RewardInsufficientPointsError extends Error {
  constructor() {
    super('Bạn không đủ điểm để đổi Reward Pro.')
    this.name = 'RewardInsufficientPointsError'
  }
}

export class RewardRedeemUncertainError extends Error {
  constructor() {
    super(
      'Chưa xác nhận được kết quả đổi điểm. ' +
      'Vui lòng kiểm tra lại số dư và thời hạn Reward Pro ' +
      'trước khi thực hiện thao tác khác.',
    )
    this.name = 'RewardRedeemUncertainError'
  }
}

export class RewardRedeemBusyError extends Error {
  constructor() {
    super('Một yêu cầu đổi điểm đang được xử lý.')
    this.name = 'RewardRedeemBusyError'
  }
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isReceipt(
  value: unknown,
): value is RewardRedeemReceipt {
  return (
    isRecord(value) &&
    typeof value.message === 'string' &&
    typeof value.rewardProUntil === 'string' &&
    Number.isFinite(Date.parse(value.rewardProUntil)) &&
    typeof value.remainingPoints === 'number' &&
    Number.isSafeInteger(value.remainingPoints) &&
    value.remainingPoints >= 0
  )
}

// Ngăn các thao tác redeem đồng thời trong cùng tab.
// Đây không phải cơ chế idempotency phía Backend.
let redeemInFlight = false

export async function redeemRewardPro(): Promise<RewardRedeemReceipt> {
  if (redeemInFlight) {
    throw new RewardRedeemBusyError()
  }

  redeemInFlight = true

  try {
    const baseUrl =
      import.meta.env.VITE_API_BASE_URL?.trim()

    if (!baseUrl) {
      throw new Error('Chưa cấu hình địa chỉ API.')
    }

    // Chuẩn bị phiên hợp lệ TRƯỚC khi gửi POST.
    const session = await ensureAuthSession()

    let response: Response

    try {
      response = await fetch(
        `${baseUrl.replace(/\/+$/, '')}/rewards/redeem`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            Authorization:
              `${session.tokenType} ${session.accessToken}`,
          },
          signal: AbortSignal.timeout(15000),
          cache: 'no-store',
        },
      )
    } catch {
      // Request có thể đã đến BE và đã được xử lý.
      // Tuyệt đối không tự động retry POST.
      throw new RewardRedeemUncertainError()
    }

    if (response.status === 401) {
      throw new AuthExpiredError()
    }

    const body: unknown = await response.json().catch(
      () => null,
    )

    if (!response.ok) {
      const code =
        isRecord(body) &&
        isRecord(body.error) &&
        typeof body.error.code === 'string'
          ? body.error.code
          : null

      if (
        response.status === 400 &&
        code === 'INSUFFICIENT_POINTS'
      ) {
        throw new RewardInsufficientPointsError()
      }

      if (response.status === 403) {
        throw new Error(
          'Tài khoản không được phép đổi điểm.',
        )
      }

      if (response.status === 429) {
        throw new Error(
          'Bạn thao tác quá nhiều lần. ' +
          'Vui lòng kiểm tra số dư trước khi thử lại.',
        )
      }

      if (response.status === 409) {
        throw new Error(
          'Giao dịch xung đột. ' +
          'Vui lòng kiểm tra lại số dư và quyền lợi.',
        )
      }

      if (response.status >= 500) {
        throw new RewardRedeemUncertainError()
      }

      throw new Error(
        `Không thể đổi điểm (${response.status}).`,
      )
    }

    if (!isRecord(body) || !isReceipt(body.data)) {
      // Server có thể đã commit giao dịch, nhưng
      // phản hồi không đủ dữ liệu để xác nhận.
      throw new RewardRedeemUncertainError()
    }

    return {
      message: body.data.message,
      rewardProUntil: body.data.rewardProUntil,
      remainingPoints: body.data.remainingPoints,
    }
  } finally {
    redeemInFlight = false
  }
}
