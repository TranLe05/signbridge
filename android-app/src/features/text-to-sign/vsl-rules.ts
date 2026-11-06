/** QT1–QT5 supplied by the project owner on 2026-11-01.
 * Bounded simple-clause parser; does not claim to parse unrestricted Vietnamese.
 * Names/foreign words remain intact for downstream fingerspelling lookup.
 */
export interface VslRuleResult { gloss: string; rules: string[] }
const verbs = ['yêu cầu', 'cung cấp', 'báo cáo', 'đăng ký', 'kiểm tra', 'xác nhận', 'thanh toán', 'tiếp nhận', 'giải quyết', 'hướng dẫn', 'chuẩn bị', 'chăm sóc', 'điều trị', 'khám', 'uống', 'ăn', 'học', 'đọc', 'viết', 'mua', 'bán', 'thích', 'ghét', 'yêu', 'nhớ', 'biết', 'hiểu', 'gặp', 'giúp', 'làm', 'xem', 'nghe', 'nói', 'hỏi', 'trả lời', 'nộp', 'nhận', 'gửi', 'lấy', 'mang', 'mở', 'đóng', 'đo', 'tiêm', 'đau', 'cần', 'muốn', 'có', 'đi', 'đến', 'về', 'ở']
  .sort((a, b) => b.length - a.length)
const question = /^(ai|gì|nào|đâu|mấy|bao nhiêu|khi nào|ở đâu|tại sao|vì sao|thế nào|như thế nào)$/iu
const tailQuestion = /(?:^|\s)(đúng không|phải không|hay không|bao nhiêu|khi nào|ở đâu|tại sao|vì sao|như thế nào|thế nào|ai|gì|nào|đâu|mấy)$/iu
const numberWords = '(?:một|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười|mươi|trăm|nghìn|ngàn|triệu|tỷ|linh|lẻ)'
const quantity = new RegExp(`^(\\d+(?:[.,]\\d+)?|${numberWords}(?:\\s+${numberWords})*)\\s+(.+)$`, 'iu')
function reorderQuantity(phrase: string): string {
  const match = phrase.match(quantity)
  if (!match || /^(nay|ngoái|trước|sau|tuần|tháng)$/iu.test(match[2])) return phrase
  return `${match[2]} ${match[1].toLocaleLowerCase('vi-VN')}`
}
function sentenceCase(text: string) { return text.charAt(0).toLocaleUpperCase('vi-VN') + text.slice(1) }
export function applyVslRules(input: string): VslRuleResult | null {
  const original = input.normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!original || original.length > 200) return null
  const punctuation = original.endsWith('?') ? '?' : ''
  let text = original.replace(/[.!?。]+$/u, '').trim()
  // Multiple clauses need syntactic analysis beyond the supplied simple-sentence rules.
  if (/(?:^|\s)(nhé|nha|nhá|ạ|nhỉ|hả|à)$/iu.test(text)) return null
  if (/[,;:!?。]|\s(?:nhưng|nếu|thì|bởi vì|và|hoặc|rồi)\s/iu.test(text)) return null
  // Accompaniment uses the existing curated dataset/narrow backend pattern.
  if (/(?:^|\s)(với|cùng)(?:\s|$)/iu.test(text)) return null
  let ask = ''
  const ending = text.match(tailQuestion)
  if (ending) { ask = ending[1]; text = text.slice(0, ending.index).trim() }
  // Fronted WH is a subject only for "ai"; other fronting remains unparsed.
  const frontWh = text.match(/^ai\s+/iu)
  if (frontWh) { if (ask) return null; ask = text.slice(0, 2); text = text.slice(frontWh[0].length) }
  else if (/^(bao nhiêu|khi nào|ở đâu|tại sao|vì sao|thế nào|như thế nào)\s/iu.test(text)) return null
  let found: { subject: string; verb: string; object: string } | null = null
  // Scan word boundaries in source order; prefer a multiword verb at the same position.
  for (let index = 0; index < text.length; index++) {
    if (index && text[index - 1] !== ' ') continue
    for (const verb of verbs) {
      const part = text.slice(index, index + verb.length)
      if (part.toLocaleLowerCase('vi-VN') !== verb || (text[index + verb.length] && text[index + verb.length] !== ' ')) continue
      found = { subject: text.slice(0, index).trim(), verb: part, object: text.slice(index + verb.length).trim() }
      break
    }
    if (found) break
  }
  if (!found) {
    if (ask) return null
    const gloss = reorderQuantity(text)
    return gloss !== text ? { gloss: sentenceCase(gloss), rules: ['QT1'] } : null
  }
  let { subject, verb, object } = found
  // Multiple predicates / a verb inside the object need a fuller syntactic parser.
  const objectWords = object.toLocaleLowerCase('vi-VN').split(' ')
  if (object && verbs.some(value => {
    const parts = value.split(' ')
    return objectWords.some((_, index) => objectWords.slice(index, index + parts.length).join(' ') === value)
  })) return null
  const rules: string[] = []
  let negative = ''
  const neg = subject.match(/(?:^|\s)(không|chưa|chẳng|chả)$/iu)
  if (neg) { negative = neg[1]; subject = subject.slice(0, neg.index).trim() }
  // These need extra grammar rules; do not guess away particles, negation or aspect.
  if (/(?:^|\s)(đang|đã|sẽ)(?:\s|$)/iu.test(subject) || /(?:^|\s)(không|chưa|chẳng|chả)(?:\s|$)/iu.test(subject + ' ' + object)) return null
  if (question.test(subject)) { if (ask) return null; ask = subject; subject = '' }
  const countQuestion = object.match(/^(mấy|bao nhiêu)\s+(.+)$/iu)
  if (countQuestion) {
    if (ask) return null
    ask = countQuestion[1]; object = countQuestion[2]
  }
  const orderedObject = reorderQuantity(object)
  if (orderedObject !== object) rules.push('QT1')
  object = orderedObject
  if (object) rules.push('QT3')
  if (negative) rules.push(subject && object ? 'QT5' : 'QT2')
  if (ask) rules.push('QT4')
  if (!rules.length) return null
  // Proper names and foreign words are never lowercased or split into invented signs.
  verb = verb.toLocaleLowerCase('vi-VN')
  const gloss = sentenceCase([subject, object, verb, negative.toLocaleLowerCase('vi-VN'), ask.toLocaleLowerCase('vi-VN')].filter(Boolean).join(' ')) + (ask || punctuation ? '?' : '')
  return { gloss, rules }
}
