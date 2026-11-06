import { motionAssetUrl } from './asset-url'
import type {
  SequenceClipReference,
} from '../text-to-sign/sequence-playback.adapter'

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export async function resolveCatalogPoseUrl(
  clip: SequenceClipReference,
  signal: AbortSignal,
): Promise<string> {
  signal.throwIfAborted()

  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  const url = new URL(
    `${baseUrl.replace(/\/+$/, '')}/motions`,
  )
  url.searchParams.set('signId', clip.signId)

  const requestSignal = AbortSignal.any([
    signal,
    AbortSignal.timeout(15_000),
  ])

  const response = await fetch(url, {
    signal: requestSignal,
    headers: {
      Accept: 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(
      `Không tải được danh mục chuyển động: HTTP ${response.status}.`,
    )
  }

  const body: unknown = await response.json()

  requestSignal.throwIfAborted()

  if (!isRecord(body) || !Array.isArray(body.data)) {
    throw new Error('Phản hồi danh mục chuyển động không hợp lệ.')
  }

  const matches = body.data.filter(
    (item: unknown) =>
      isRecord(item) &&
      item.id === clip.motionId &&
      item.signId === clip.signId,
  )

  if (matches.length !== 1 || !isRecord(matches[0])) {
    throw new Error(
      'Không tìm thấy duy nhất chuyển động khớp với ký hiệu.',
    )
  }

  return motionAssetUrl(matches[0])
}