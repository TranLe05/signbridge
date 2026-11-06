export interface EntitlementGrant {
  status: 'active' | 'inactive' | 'expired'
  expiresAt: string | null
}

export interface EntitlementSummary {
  // Quyền hiện tại do máy chủ xác định.
  accessLevel: 'free' | 'pro' | null
  planLabel: 'Free' | 'Reward Pro' | 'Pro' | 'Organization Pro'
  paidProSupported: boolean

  // Giữ riêng hai nguồn quyền, không tự tính stacking.
  paidPro: EntitlementGrant | null
  rewardPro: EntitlementGrant | null
  organizationPro?: EntitlementGrant | null

  contributionPoints: number | null
}

export interface EntitlementAdapter {
  /**
   * Giao diện nội bộ FE, không phải schema HTTP của BE.
   * Phải đọc quyền của tài khoản đang đăng nhập.
   * Không suy gói từ điểm hoặc tự cộng thời hạn.
   */
  getSummary(signal: AbortSignal): Promise<EntitlementSummary>
}

export class EntitlementUnavailableError extends Error {
  constructor() {
    super('Thông tin quyền sử dụng hiện chưa sẵn sàng.')
    this.name = 'EntitlementUnavailableError'
  }
}

let entitlementAdapter: EntitlementAdapter | null = null

export function configureEntitlementAdapter(
  adapter: EntitlementAdapter | null,
): void {
  entitlementAdapter = adapter
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isGrant(value: unknown): value is EntitlementGrant {
  return (
    isRecord(value) &&
    (
      value.status === 'active' ||
      value.status === 'inactive' ||
      value.status === 'expired'
    ) &&
    (
      value.expiresAt === null ||
      (
        typeof value.expiresAt === 'string' &&
        Number.isFinite(Date.parse(value.expiresAt))
      )
    )
  )
}

function isSummary(value: unknown): value is EntitlementSummary {
  return (
    isRecord(value) &&
    (
      value.accessLevel === null ||
      value.accessLevel === 'free' ||
      value.accessLevel === 'pro'
    ) &&
    (value.planLabel === 'Free' || value.planLabel === 'Reward Pro' || value.planLabel === 'Pro' || value.planLabel === 'Organization Pro') &&
    typeof value.paidProSupported === 'boolean' &&
    (value.paidPro === null || isGrant(value.paidPro)) &&
    (value.rewardPro === null || isGrant(value.rewardPro)) &&
    (value.organizationPro === undefined || value.organizationPro === null || isGrant(value.organizationPro)) &&
    (
      value.contributionPoints === null ||
      (
        typeof value.contributionPoints === 'number' &&
        Number.isSafeInteger(value.contributionPoints) &&
        value.contributionPoints >= 0
      )
    )
  )
}

export async function getEntitlementSummary(
  signal: AbortSignal,
): Promise<EntitlementSummary> {
  if (signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError')
  }

  const adapter = entitlementAdapter

  if (!adapter) {
    throw new EntitlementUnavailableError()
  }

  const result: unknown = await adapter.getSummary(signal)

  if (signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError')
  }

  return parseEntitlementSummary(result)
}

export function parseEntitlementSummary(value: unknown): EntitlementSummary {
  if (!isSummary(value)) {
    throw new Error('Dữ liệu quyền sử dụng không hợp lệ.')
  }
  return {
    accessLevel: value.accessLevel,
    planLabel: value.planLabel,
    paidProSupported: value.paidProSupported,
    paidPro: value.paidPro ? { ...value.paidPro } : null,
    rewardPro: value.rewardPro ? { ...value.rewardPro } : null,
    ...(value.organizationPro !== undefined ? { organizationPro: value.organizationPro ? { ...value.organizationPro } : null } : {}),
    contributionPoints: value.contributionPoints,
  }
}
