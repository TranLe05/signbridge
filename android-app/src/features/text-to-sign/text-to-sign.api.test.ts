import { describe, expect, it } from 'vitest'
import { parseTextToSignResponse } from './text-to-sign.api'
function reply(text: string, word: string) {
  const motion = { id: 'motion', signId: 'sign' }
  return { data: { text, tokens: [{ text, word, status: 'resolved', signId: 'sign', motion }], sequence: [motion], summary: { total: 1, resolved: 1, unknownToken: 0, missingSign: 0, missingMotion: 0, complete: true } } }
}
describe('motion identity against an older deployed backend', () => {
  it.each([['tới', 'Tôi'], ['mã', 'Má'], ['tôi', 'Tới']])('never plays %s as %s', (text, word) => {
    expect(parseTextToSignResponse(reply(text, word), text).sequence[0]).toEqual({ token: text, status: 'unknown_token', signId: null, signName: null, motionIds: [] })
  })
  it.each([['tôi', 'Tôi'], ['toi', 'Tôi'], ['tới', 'Tới'], ['chào bạn', 'Xin chào'], ['truong hoc', 'Trường học']])('preserves exact, accentless or alias lookup: %s', (text, word) => {
    expect(parseTextToSignResponse(reply(text, word), text).sequence[0].motionIds).toEqual(['motion'])
  })
})
