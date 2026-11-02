/**
 * TEXT_SIMPLIFIER_DATASET.xlsx: exact sample-pair lookup only.
 * The workbook is a sample dataset, not a general-purpose VSL grammar engine.
 * A null sample result is not a failure of Dictionary word composition.
 * Callers may compose catalog words explicitly, without claiming VSL grammar.
 */
export interface SimplifierEntry {
  vi: string
  vsl: string
  kind: string
  domain: string
}

interface Dataset {
  version: number
  entries: SimplifierEntry[]
}

export interface TextConversion {
  input: string
  vsl: string
  source: 'dataset' | 'catalog-term'
}

function normalizeKey(value: string): string {
  return value.normalize('NFC')
    .toLocaleLowerCase('vi-VN')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[!?.,;:。]+$/u, '')
    .trim()
}

async function loadPairs(signal: AbortSignal): Promise<SimplifierEntry[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/text-simplifier.v1.json`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal,
  })
  if (!response.ok) throw new Error('Không tải được quy tắc chuyển văn bản từ SignBridge.')
  const value: unknown = await response.json()
  if (!value || typeof value !== 'object' || !('version' in value) ||
    !('entries' in value) || value.version !== 1 || !Array.isArray(value.entries)) {
    throw new Error('Bộ quy tắc chuyển văn bản không hợp lệ.')
  }
  const dataset = value as Dataset
  if (!dataset.entries.every(entry => entry && typeof entry.vi === 'string' &&
    typeof entry.vsl === 'string' && entry.vi.trim() && entry.vsl.trim())) {
    throw new Error('Dữ liệu câu mẫu không hợp lệ.')
  }
  return dataset.entries
}

/** Exact match for dataset sentence; exact catalog term is permitted as an identity transformation. */
export async function convertVietnameseToVsl(
  text: string,
  catalogTerms: readonly string[],
  signal: AbortSignal,
): Promise<TextConversion | null> {
  signal.throwIfAborted()
  const key = normalizeKey(text)
  if (!key) return null
  const term = catalogTerms.find(item => normalizeKey(item) === key)
  if (term) return { input: text.trim(), vsl: term, source: 'catalog-term' }
  const entries = await loadPairs(signal)
  signal.throwIfAborted()
  const outputs = new Map<string, string>()
  for (const entry of entries) {
    if (normalizeKey(entry.vi) === key) outputs.set(normalizeKey(entry.vsl), entry.vsl.trim())
  }
  // If dataset contains inconsistent alternatives, do not choose arbitrarily.
  if (outputs.size > 1) return null
  if (outputs.size === 1) return { input: text.trim(), vsl: [...outputs.values()][0], source: 'dataset' }
  return null
}

/** Only inverse unique examples; ambiguity (e.g. negative vs question) returns null. */
export async function convertVslToVietnamese(
  text: string,
  signal: AbortSignal,
): Promise<string | null> {
  signal.throwIfAborted()
  const key = normalizeKey(text)
  if (!key) return null
  const entries = await loadPairs(signal)
  signal.throwIfAborted()
  const sources = new Map<string, string>()
  for (const entry of entries) {
    if (normalizeKey(entry.vsl) === key) sources.set(normalizeKey(entry.vi), entry.vi.trim())
  }
  return sources.size === 1 ? [...sources.values()][0] : null
}
