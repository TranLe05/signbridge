import { describe, expect, it } from 'vitest'
import { applyVslRules } from './vsl-rules'
describe('project rule table QT1–QT5', () => {
  it.each([
    ['Hai quả táo', 'Quả táo hai'],
    ['Không ăn', 'Ăn không'],
    ['Cô ấy ăn táo', 'Cô ấy táo ăn'],
    ['Ai ăn táo?', 'Táo ăn ai?'],
    ['Cường không ăn táo', 'Cường táo ăn không'],
    ['Bác sĩ Cường học React', 'Bác sĩ Cường React học'],
    ['Cô ấy ăn hai quả táo', 'Cô ấy quả táo hai ăn'],
    ['Cô ấy không ăn hai quả táo', 'Cô ấy quả táo hai ăn không'],
    ['Cô ấy ăn 2 quả táo đúng không?', 'Cô ấy quả táo 2 ăn đúng không?'],
    ['Cô ấy ăn gì?', 'Cô ấy ăn gì?'],
    ['Tôi chưa đọc sách', 'Tôi sách đọc chưa'],
    ['Tôi không có quyển sách.', 'Tôi quyển sách có không'],
    ['Bạn có mấy quyển sách?', 'Bạn quyển sách có mấy?'],
  ])('%s → %s', (input, expected) => {
    expect(applyVslRules(input)?.gloss).toBe(expected)
  })
  it.each(['Tôi muốn ăn táo', 'Người bán hàng ăn táo', 'Tôi đi nhé', 'Tôi đang ăn táo', 'Tôi đi', 'Nếu tôi ăn thì tôi no', 'Tôi ăn táo và bạn uống nước', 'Khi nào bạn ăn táo?', 'Tôi, bạn ăn táo'])('declines unsupported parsing: %s', text => {
    expect(applyVslRules(text)).toBeNull()
  })
})
