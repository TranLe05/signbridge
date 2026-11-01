import type { ApiLearningProgressItem } from './learning.api'

export type ProgressFilter = 'all' | 'remembered' | 'learning'
export const PROGRESS_PAGE_SIZE = 10
export const PROGRESS_FETCH_LIMIT = 500

export function selectProgressItems(items: ApiLearningProgressItem[], filter: ProgressFilter, query: string) {
  const search = query.trim().normalize('NFC').toLocaleLowerCase('vi-VN')
  return items.filter(item =>
    (filter === 'all' || (filter === 'remembered' ? item.remembered : !item.remembered)) &&
    item.word.normalize('NFC').toLocaleLowerCase('vi-VN').includes(search),
  )
}

export function formatReviewTime(value: string | null): string {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Chưa có thời gian đánh giá'
  return new Date(value).toLocaleString('vi-VN')
}
