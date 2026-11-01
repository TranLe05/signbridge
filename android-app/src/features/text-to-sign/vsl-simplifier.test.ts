import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { convertVietnameseToVsl, convertVslToVietnamese } from './vsl-simplifier'

const data = {
  version: 1,
  entries: [
    { vi: 'Tôi không có quyển sách.', vsl: 'Tôi sách có không', kind: 'Phủ định', domain: 'ĐỜI SỐNG' },
    { vi: 'Bác sĩ không đo huyết áp', vsl: 'Bác sĩ huyết áp đo không', kind: 'Phủ định', domain: 'Y TẾ' },
    { vi: 'Bác sĩ có đo huyết áp không?', vsl: 'Bác sĩ huyết áp đo không', kind: 'Nghi vấn', domain: 'Y TẾ' },
  ],
}
let mock: ReturnType<typeof vi.fn>
beforeEach(() => {
  mock = vi.fn().mockResolvedValue(new Response(JSON.stringify(data), { status: 200 }))
  vi.stubGlobal('fetch', mock)
})
afterEach(() => vi.unstubAllGlobals())
const signal = () => new AbortController().signal

describe('TEXT_SIMPLIFIER_DATASET, fail closed', () => {
  it('uses exact sentence pair, not direct Vietnamese tokenization', async () => {
    await expect(convertVietnameseToVsl('Tôi không có quyển sách.', [], signal()))
      .resolves.toMatchObject({ vsl: 'Tôi sách có không', source: 'dataset' })
  })
  it('accepts only an exact listed sign as identity conversion', async () => {
    await expect(convertVietnameseToVsl('Tôi', ['Tôi', 'Đọc sách'], signal()))
      .resolves.toMatchObject({ vsl: 'Tôi', source: 'catalog-term' })
  })
  it('blocks unsupported sentences, preventing surplus signs', async () => {
    await expect(convertVietnameseToVsl('Tôi học ngôn ngữ ký hiệu hôm nay.', [], signal()))
      .resolves.toBeNull()
  })
  it('declines ambiguous reverse conversion', async () => {
    await expect(convertVslToVietnamese('Bác sĩ huyết áp đo không', signal()))
      .resolves.toBeNull()
  })
  it('converts only unambiguous reverse examples', async () => {
    await expect(convertVslToVietnamese('Tôi sách có không', signal()))
      .resolves.toBe('Tôi không có quyển sách.')
  })
})
