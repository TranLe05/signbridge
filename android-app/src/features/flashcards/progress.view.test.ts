import { describe, expect, it } from 'vitest'
import { formatReviewTime, selectProgressItems } from './progress.view'
import type { ApiLearningProgressItem } from './learning.api'

const make = (signId: string, word: string, remembered: boolean): ApiLearningProgressItem => ({
  signId, word, remembered, correctCount: 2, incorrectCount: 1, lastReviewedAt: null,
})
const items = [make('ban', 'Bạn', true), make('table', 'Bàn', false), make('eat', 'Ăn', false)]

describe('Progress list from saved learning records', () => {
  it('keeps Vietnamese label identity and normalizes decomposed input', () => {
    expect(selectProgressItems(items, 'all', ' BẠN ')).toEqual([items[0]])
    expect(selectProgressItems(items, 'all', 'Ăn'.normalize('NFD'))).toEqual([items[2]])
  })
  it('combines remembered state and search without changing server records', () => {
    expect(selectProgressItems(items, 'remembered', '')).toEqual([items[0]])
    expect(selectProgressItems(items, 'learning', 'Bàn')).toEqual([items[1]])
    expect(selectProgressItems(items, 'learning', 'Bạn')).toEqual([])
    expect(items.map(item => item.remembered)).toEqual([true, false, false])
  })
  it('does not invent a timestamp for unreviewed signs', () => {
    expect(formatReviewTime(null)).toBe('Chưa có thời gian đánh giá')
    expect(formatReviewTime('invalid')).toBe('Chưa có thời gian đánh giá')
    expect(formatReviewTime('2026-11-01T08:00:00Z')).toContain('2026')
  })
})
