export interface CatalogVideo {
  signId: string
  signKey: string
  region: string
  videoUrl: string
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export async function loadCatalogVideos(
  signal: AbortSignal,
): Promise<CatalogVideo[]> {
  const response = await fetch(
    `${import.meta.env.BASE_URL}videos/sol/south/catalog-videos.json`,
    {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.any([
        signal,
        AbortSignal.timeout(15_000),
      ]),
      cache: 'no-cache',
    },
  )

  if (!response.ok) {
    throw new Error('Không tải được danh sách video ký hiệu.')
  }

  const body: unknown = await response.json()

  if (
    !isRecord(body) ||
    body.version !== 1 ||
    !Array.isArray(body.items)
  ) {
    throw new Error('Danh sách video không hợp lệ.')
  }

  const videos: CatalogVideo[] = []
  const keys = new Set<string>()

  for (const item of body.items) {
    if (!isCatalogVideo(item)) {
      throw new Error('Thông tin video ký hiệu không hợp lệ.')
    }

    if (keys.has(item.signKey)) {
      throw new Error('Danh sách video có ký hiệu trùng lặp.')
    }

    keys.add(item.signKey)

    videos.push({
      signId: item.signId,
      signKey: item.signKey,
      region: item.region,
      videoUrl: item.videoUrl,
    })
  }

  return videos
}

export function findCatalogVideo(
  videos: readonly CatalogVideo[],
  signId: string,
  signKey: string,
  region: string,
): CatalogVideo | null {
  const match = videos.find(
    (video) =>
      video.signKey === signKey &&
      video.region === region,
  )

  if (!match) return null

  if (match.signId !== signId) {
    throw new Error(
      'Video chưa khớp dữ liệu từ điển hiện tại.',
    )
  }

  return match
}

export async function getCatalogVideo(
  signId: string,
  signKey: string,
  region: string,
  signal: AbortSignal,
): Promise<CatalogVideo | null> {
  return findCatalogVideo(await loadCatalogVideos(signal), signId, signKey, region)
}

export function isCatalogVideo(value: unknown): value is CatalogVideo {
  return isRecord(value)
    && typeof value.signId === 'string' && value.signId.length > 0
    && typeof value.signKey === 'string' && /^[a-z0-9_-]+$/.test(value.signKey)
    && value.region === 'south'
    && value.videoUrl === 'https://assets.signbridge.id.vn/videos/sol/south/' + value.signKey + '.mp4'
}
