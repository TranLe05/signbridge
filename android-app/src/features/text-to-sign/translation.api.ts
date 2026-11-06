import { ensureAuthSession } from '../auth/auth.service'

export interface TranslationEntry {
  id: string
  sourceText: string
  gloss: string | null
  matchKind: 'human-reviewed' | 'rule-table' | 'dataset' | 'dataset-particle' | 'draft-pattern' | 'catalog-term' | 'lexical-context' | 'unsupported'
  ruleVersion: string
  complete: boolean
  missingTokens: Array<{ token: string; status: string }>
  createdAt: string
}
export interface TranslationProposal {
  id: string
  gloss: string
  status: 'pending' | 'approved' | 'rejected'
  votes: number
  ratio: number
  distanceToRule: number | null
}
export interface TranslationRanking {
  proposals: TranslationProposal[]
  leaderProposalId: string | null
  rankingStatus: string
  ruleReferenceAvailable: boolean
  totalVotes: number
}
export interface HistoryPage { items: TranslationEntry[]; page: number; pageSize: number; total: number }

async function request<T>(endpoint: string, method: string, payload?: unknown, signal?: AbortSignal): Promise<T> {
  const session = await ensureAuthSession()
  const base = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '')
  if (!base) throw new Error('Chưa cấu hình địa chỉ API.')
  let response: Response
  try {
    response = await fetch(`${base}${endpoint}`, {
      method,
      signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        Authorization: `${session.tokenType} ${session.accessToken}`,
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    })
  } catch {
    if (signal?.aborted) throw new Error('Yêu cầu đã bị hủy hoặc hết thời gian xử lý.')
    throw new Error('Không kết nối được Backend. Kiểm tra API đang chạy, URL cấu hình và CORS.')
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error('Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.')
    if (response.status === 404) throw new Error('API lịch sử và quy tắc chưa được triển khai lên Backend.')
    if (response.status === 409) throw new Error('Dữ liệu thay đổi đồng thời. Vui lòng tải lại và thử lại.')
    if (response.status >= 500) throw new Error(`Backend lỗi HTTP ${response.status}. Kiểm tra log Backend và migration CSDL.`)
    throw new Error(`API từ chối yêu cầu (HTTP ${response.status}).`)
  }
  const body: unknown = await response.json()
  if (typeof body !== 'object' || body === null || !('data' in body)) throw new Error('API trả về dữ liệu không hợp lệ.')
  return body.data as T
}

export async function translateWithHistory(text: string, signal?: AbortSignal): Promise<TranslationEntry> {
  return request<TranslationEntry>('/translations/resolve', 'POST', { text, clientRequestId: crypto.randomUUID() }, signal)
}
export const listTranslationHistory = (page = 1, signal?: AbortSignal) =>
  request<HistoryPage>(`/translations/history?page=${page}&pageSize=15`, 'GET', undefined, signal)
export const listProposals = (id: string) =>
  request<TranslationRanking>(`/translations/history/${encodeURIComponent(id)}/proposals`, 'GET')
export const proposeTranslation = (id: string, gloss: string) =>
  request<{ id: string }>(`/translations/history/${encodeURIComponent(id)}/corrections`, 'POST', { gloss })
export const voteTranslation = (id: string) =>
  request<TranslationRanking>(`/translations/proposals/${encodeURIComponent(id)}/vote`, 'POST')
export const deleteTranslation = (id: string) =>
  request<{ deleted: boolean }>(`/translations/history/${encodeURIComponent(id)}`, 'DELETE')
export const deleteAllTranslationData = () =>
  request<{ deleted: boolean }>('/translations/my-data', 'DELETE')

export async function convertRecognitionText(text: string, inputMode: 'standard' | 'gloss', signal: AbortSignal) {
  const value = await request<{ textStandard: string | null; textVsl: string | null }>(
    '/translations/text-modes', 'POST', { text, inputMode }, AbortSignal.any([signal, AbortSignal.timeout(15_000)]))
  if (!value || ![value.textStandard, value.textVsl].every(item => item === null || typeof item === 'string')) {
    throw new Error('Dữ liệu chuyển văn bản không hợp lệ.')
  }
  return value
}
