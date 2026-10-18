export type ContributionStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'

export type ContributionHistoryFilter =
  | 'all'
  | ContributionStatus

export interface ContributionHistoryItem {
  id: string
  meaning: string
  createdAt: string
  status: ContributionStatus
  pointsAwarded: number | null
  rejectionReason: string | null
}

export interface ContributionHistorySummary {
  pending: number
  accepted: number
  rejected: number
}

export interface ContributionHistoryPageData {
  items: ContributionHistoryItem[]

  // Tổng toàn bộ lịch sử, không phải số lượng trên trang hiện tại.
  // Adapter trả null nếu máy chủ chưa cung cấp.
  summary: ContributionHistorySummary | null

  nextCursor: string | null
}

export interface ContributionHistoryQuery {
  filter: ContributionHistoryFilter
  cursor: string | null
  pageSize: number
}

export interface ContributionHistoryAdapter {
  // Đây là giao diện nội bộ FE.
  // Adapter chịu trách nhiệm ánh xạ endpoint và dữ liệu BE.
  getHistory(
    query: ContributionHistoryQuery,
    signal: AbortSignal,
  ): Promise<ContributionHistoryPageData>
}

export class ContributionHistoryUnavailableError extends Error {
  constructor() {
    super('Lịch sử đóng góp hiện chưa sẵn sàng.')
    this.name = 'ContributionHistoryUnavailableError'
  }
}

let historyAdapter: ContributionHistoryAdapter | null = null

export function configureContributionHistoryAdapter(
  adapter: ContributionHistoryAdapter | null,
): void {
  historyAdapter = adapter
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isCount(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0
  )
}

function isStatus(value: unknown): value is ContributionStatus {
  return (
    value === 'pending' ||
    value === 'accepted' ||
    value === 'rejected'
  )
}

function isHistoryItem(
  value: unknown,
): value is ContributionHistoryItem {
  if (!isRecord(value)) return false

  return (
    typeof value.id === 'string' &&
    value.id.trim().length > 0 &&
    typeof value.meaning === 'string' &&
    value.meaning.trim().length > 0 &&
    typeof value.createdAt === 'string' &&
    Number.isFinite(Date.parse(value.createdAt)) &&
    isStatus(value.status) &&
    (value.pointsAwarded === null || isCount(value.pointsAwarded)) &&
    (
      value.status === 'accepted' ||
      value.pointsAwarded === null ||
      value.pointsAwarded === 0
    ) &&
    (
      value.rejectionReason === null ||
      typeof value.rejectionReason === 'string'
    )
  )
}

function isSummary(
  value: unknown,
): value is ContributionHistorySummary {
  return (
    isRecord(value) &&
    isCount(value.pending) &&
    isCount(value.accepted) &&
    isCount(value.rejected)
  )
}

function isHistoryPage(
  value: unknown,
): value is ContributionHistoryPageData {
  return (
    isRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(isHistoryItem) &&
    (
      value.summary === null ||
      isSummary(value.summary)
    ) &&
    (
      value.nextCursor === null ||
      (
        typeof value.nextCursor === 'string' &&
        value.nextCursor.trim().length > 0
      )
    )
  )
}

export async function getContributionHistory(
  query: ContributionHistoryQuery,
  signal: AbortSignal,
): Promise<ContributionHistoryPageData> {
  if (signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError')
  }

  const adapter = historyAdapter

  if (!adapter) {
    throw new ContributionHistoryUnavailableError()
  }

  const result: unknown = await adapter.getHistory(query, signal)

  if (signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError')
  }

  if (!isHistoryPage(result)) {
    throw new Error('Dữ liệu lịch sử đóng góp không hợp lệ.')
  }

  const ids = new Set(result.items.map((item) => item.id))

  if (
    ids.size !== result.items.length ||
    result.items.length > query.pageSize ||
    (
      query.filter !== 'all' &&
      result.items.some((item) => item.status !== query.filter)
    ) ||
    (
      query.cursor !== null &&
      result.nextCursor === query.cursor
    ) ||
    (
      result.items.length === 0 &&
      result.nextCursor !== null
    )
  ) {
    throw new Error('Dữ liệu phân trang đóng góp không hợp lệ.')
  }

  return {
    items: result.items.map((item) => ({ ...item })),
    summary: result.summary ? { ...result.summary } : null,
    nextCursor: result.nextCursor,
  }
}