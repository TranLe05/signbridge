import { getSigns } from '../dictionary/catalog.service'
import { TEXT_TO_SIGN_MAX_LENGTH } from './text-to-sign.service'

/**
 * Read every Dictionary page, including signs with video but no avatar motion.
 */
export async function getAvailableTextToSignWords(signal: AbortSignal): Promise<string[]> {
  if (signal.aborted) throw new DOMException('Đã hủy yêu cầu', 'AbortError')
  const firstPage = await getSigns({ page: 1, pageSize: 100 }, signal)

  const signs = [...firstPage.items]
  for (let page = 2; page <= firstPage.pagination.totalPages; page += 1) {
    if (signal.aborted) throw new DOMException('Đã hủy yêu cầu', 'AbortError')
    const response = await getSigns({ page, pageSize: 100 }, signal)
    signs.push(...response.items)
  }

  const seen = new Set<string>()
  const words: string[] = []
  for (const sign of signs) {
    const word = sign.word.trim()
    if (!word || word.length > TEXT_TO_SIGN_MAX_LENGTH) continue
    const key = word.normalize('NFC').toLocaleLowerCase('vi-VN')
    if (seen.has(key)) continue
    seen.add(key)
    words.push(word)
  }

  return words.sort((a, b) => a.localeCompare(b, 'vi-VN'))
}
