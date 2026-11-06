import type {
  CatalogCategory,
  CatalogMotion,
  CatalogPagination,
  CatalogSearch,
  CatalogSign,
  CatalogSignDetail,
  CatalogSignsResult,
} from './catalog.type'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isCategory(value: unknown): value is CatalogCategory {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.slug === 'string' &&
    typeof value.name === 'string' &&
    isNullableString(value.description) &&
    typeof value.sortOrder === 'number' &&
    Number.isFinite(value.sortOrder)
  )
}

function isSign(value: unknown): value is CatalogSign {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.key === 'string' &&
    typeof value.word === 'string' &&
    typeof value.gloss === 'string' &&
    isCategory(value.category) &&
    typeof value.region === 'string' &&
    typeof value.hasRegionalVariant === 'boolean' &&
    typeof value.validationStatus === 'string'
  )
}

function isMotion(value: unknown): value is CatalogMotion {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.signId === 'string' &&
    typeof value.region === 'string' &&
    typeof value.skeletonVersion === 'string' &&
    typeof value.motionVersion === 'string' &&
    typeof value.assetUri === 'string' &&
    (value.assetUrl === undefined || value.assetUrl === null || typeof value.assetUrl === 'string') &&
    typeof value.clipName === 'string' &&
    typeof value.durationMs === 'number' &&
    Number.isFinite(value.durationMs) &&
    value.durationMs >= 0 &&
    typeof value.sampleRate === 'number' &&
    Number.isFinite(value.sampleRate) &&
    value.sampleRate > 0 &&
    isNullableString(value.entryPoseKey) &&
    isNullableString(value.exitPoseKey) &&
    typeof value.faceTrack === 'boolean' &&
    typeof value.validationStatus === 'string'
  )
}

function isSignDetail(value: unknown): value is CatalogSignDetail {
  if (!isRecord(value) || !isSign(value)) return false

  return (
    isNullableString(value.description) &&
    typeof value.source === 'string' &&
    typeof value.createdAt === 'string' &&
    Array.isArray(value.motions) &&
    value.motions.every(isMotion)
  )
}

function isPagination(value: unknown): value is CatalogPagination {
  if (!isRecord(value)) return false

  return (
    typeof value.page === 'number' &&
    Number.isInteger(value.page) &&
    value.page >= 1 &&
    typeof value.pageSize === 'number' &&
    Number.isInteger(value.pageSize) &&
    value.pageSize >= 1 &&
    typeof value.totalItems === 'number' &&
    Number.isInteger(value.totalItems) &&
    value.totalItems >= 0 &&
    typeof value.totalPages === 'number' &&
    Number.isInteger(value.totalPages) &&
    value.totalPages >= 0
  )
}

export class CatalogNotFoundError extends Error {
  constructor() {
    super('Không tìm thấy ký hiệu.')
    this.name = 'CatalogNotFoundError'
  }
}

async function requestCatalog(
  path: string,
  signal?: AbortSignal,
): Promise<unknown> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  const controller = new AbortController()
  const cancel = () => controller.abort()

  if (signal?.aborted) {
    cancel()
  } else {
    signal?.addEventListener('abort', cancel, { once: true })
  }

  const timer = window.setTimeout(cancel, 15_000)

  try {
    const response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}${path}`,
      {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      },
    )

    if (!response.ok) {
      if (response.status === 404) {
        throw new CatalogNotFoundError()
      }

      if (response.status === 429) {
        throw new Error(
          'Bạn đã gửi quá nhiều yêu cầu. Vui lòng đợi rồi thử lại.',
        )
      }

      throw new Error(
        'Không tải được dữ liệu từ điển. Vui lòng thử lại.',
      )
    }

    return await response.json()
  } catch (error) {
    if (signal?.aborted) {
      throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
    }

    if (controller.signal.aborted) {
      throw new Error(
        'Máy chủ phản hồi quá lâu. Vui lòng thử lại.',
        { cause: error },
      )
    }

    if (error instanceof SyntaxError) {
      throw new Error('Dữ liệu từ điển trả về không hợp lệ.', { cause: error })
    }

    if (error instanceof TypeError) {
      throw new Error(
        'Không kết nối được máy chủ. Vui lòng kiểm tra mạng.',
        { cause: error },
      )
    }

    throw error
  } finally {
    window.clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

export async function getCategories(
  signal?: AbortSignal,
): Promise<CatalogCategory[]> {
  const body = await requestCatalog('/categories', signal)

  if (
    !isRecord(body) ||
    !Array.isArray(body.data) ||
    !body.data.every(isCategory)
  ) {
    throw new Error('Danh sách chủ đề trả về không hợp lệ.')
  }

  return body.data
}

export async function getSigns(
  filters: CatalogSearch = {},
  signal?: AbortSignal,
): Promise<CatalogSignsResult> {
  const page = filters.page ?? 1
  const pageSize = filters.pageSize ?? 20

  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  ) {
    throw new Error('Thông số phân trang không hợp lệ.')
  }

  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })

  const q = filters.q?.trim()
  const category = filters.category?.trim()
  const region = filters.region?.trim()

  if (q) params.set('q', q)
  if (category) params.set('category', category)
  if (region) params.set('region', region)

  const body = await requestCatalog(
    `/signs?${params.toString()}`,
    signal,
  )

  if (
    !isRecord(body) ||
    !isRecord(body.data) ||
    !Array.isArray(body.data.items) ||
    !body.data.items.every(isSign) ||
    !isPagination(body.meta)
  ) {
    throw new Error('Danh sách ký hiệu trả về không hợp lệ.')
  }

  return {
    items: body.data.items,
    pagination: body.meta,
  }
}

export async function getSignDetail(
  signId: string,
  signal?: AbortSignal,
): Promise<CatalogSignDetail> {
  const id = signId.trim()

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ) {
    throw new CatalogNotFoundError()
  }

  const body = await requestCatalog(
    `/signs/${encodeURIComponent(id)}`,
    signal,
  )

  if (!isRecord(body) || !isSignDetail(body.data)) {
    throw new Error('Chi tiết ký hiệu trả về không hợp lệ.')
  }

  return body.data
}