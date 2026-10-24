// Port của ai-pipeline/signtext/normalizer.py (baseline rule/từ điển, CHƯA có SME review).
// Từ điển trùng ai-pipeline/signtext/simplify_map.csv; đổi một nơi thì phải đổi nơi kia.
export const UNKNOWN = '<unk>'

const MAP: [string, string][] = [
  ['cấp cứu', 'cần giúp đỡ gấp'],
  ['bệnh viện', 'nơi chữa bệnh'],
  ['phòng khám', 'nơi khám bệnh'],
  ['xét nghiệm', 'lấy mẫu để kiểm tra'],
  ['điều trị', 'chữa bệnh'],
  ['bảo hiểm', 'tiền hỗ trợ khi đi khám'],
  ['phụ huynh', 'bố mẹ học sinh'],
  ['hiệu trưởng', 'thầy cô đứng đầu trường'],
  ['thư viện', 'nơi mượn sách'],
  ['đồng phục', 'quần áo cả trường mặc giống nhau'],
]

const PROTECT = /\d{1,2}[:h]\d{2}|\d+(?:[/.-]\d+)*|@\S+/g
const NUL = '\u0000'

export function toStandard(tokens: string[]): string {
  const good = tokens.map((t) => t.trim()).filter((t) => t && t !== UNKNOWN)
  const dedup = good.filter((t, i) => i === 0 || t.toLowerCase() !== good[i - 1].toLowerCase())
  if (!dedup.length) return tokens.filter(Boolean).join(' ') // fallback: token thô
  let s = dedup.map((t) => (t.startsWith('@') ? t.slice(1) : t)).join(' ')
  if (/^\p{L}/u.test(s) && !dedup[0].startsWith('@')) s = s[0].toUpperCase() + s.slice(1)
  return /[.?!]$/.test(s) ? s : `${s}.`
}

function swap(text: string, pairs: [string, string][]): string {
  const held: string[] = []
  let out = text.replace(PROTECT, (m) => {
    held.push(m)
    return `${NUL}${held.length - 1}${NUL}`
  })
  for (const [a, b] of [...pairs].sort((x, y) => y[0].length - x[0].length)) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'giu')
    out = out.replace(re, (m) => (/^\p{Lu}/u.test(m) ? b[0].toUpperCase() + b.slice(1) : b)) // giữ chữ hoa đầu câu
  }
  return out.replace(new RegExp(`${NUL}(\\d+)${NUL}`, 'g'), (_, i: string) => held[Number(i)])
}

export const toSimplified = (standard: string): string => swap(standard, MAP)
export const toStandardFromSimplified = (simple: string): string => swap(simple, MAP.map(([a, b]) => [b, a]))
