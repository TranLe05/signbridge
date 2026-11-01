import { getSigns } from '../dictionary/catalog.service'
import { TEXT_TO_SIGN_MAX_LENGTH } from './text-to-sign.service'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * Đọc các ký hiệu thực sự có motion từ API của chính SignBridge.
 * Không đưa vào UI những câu gợi ý được viết cứng hoặc lấy từ nguồn bên ngoài.
 * 'Có motion' không đồng nghĩa đã được chuyên gia ngôn ngữ nghiệm thu.
 */
export async function getAvailableTextToSignWords(signal: AbortSignal): Promise<string[]> {
  if (signal.aborted) throw new DOMException('Đã hủy yêu cầu', 'AbortError')
  const api = import.meta.env.VITE_API_BASE_URL?.trim()
  if (!api) throw new Error('Chưa cấu hình API SignBridge.')

  const [motionResponse, firstPage] = await Promise.all([
    fetch(`${api.replace(/\/+$/, '')}/motions`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    }),
    getSigns({ page: 1, pageSize: 100 }, signal),
  ])
  if (!motionResponse.ok) throw new Error('Không tải được danh sách chuyển động.')
  const body: unknown = await motionResponse.json()
  if (!isRecord(body) || !Array.isArray(body.data)) {
    throw new Error('Dữ liệu chuyển động không hợp lệ.')
  }
  const signIds = new Set<string>()
  for (const motion of body.data) {
    if (!isRecord(motion) || typeof motion.signId !== 'string' ||
        typeof motion.id !== 'string') {
      throw new Error('Dữ liệu chuyển động không hợp lệ.')
    }
    signIds.add(motion.signId)
  }

  const signs = [...firstPage.items]
  for (let page = 2; page <= firstPage.pagination.totalPages; page += 1) {
    if (signal.aborted) throw new DOMException('Đã hủy yêu cầu', 'AbortError')
    const response = await getSigns({ page, pageSize: 100 }, signal)
    signs.push(...response.items)
  }

  const seen = new Set<string>()
  const words: string[] = []
  for (const sign of signs) {
    if (!signIds.has(sign.id)) continue
    const word = sign.word.trim()
    if (!word || word.length > TEXT_TO_SIGN_MAX_LENGTH) continue
    const key = word.normalize('NFC').toLocaleLowerCase('vi-VN')
    if (seen.has(key)) continue
    seen.add(key)
    words.push(word)
  }

  return words.sort((a, b) => a.localeCompare(b, 'vi-VN'))
}
