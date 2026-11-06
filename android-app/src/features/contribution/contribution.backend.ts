import { ensureAuthSession } from '../auth/auth.service'
import { apiRequest, isRecord, mediaUrl, ApiError } from '../../lib/api-client'
import { toBackendConsents } from './contribution.consent'
import type { ContributionPolicy, ContributionUploadAdapter, ContributionUploadConfiguration, ContributionReceipt, ContributionSubmission } from './contribution.service'
import { ContributionReviewForbiddenError, type ContributionReviewAdapter } from './contribution.review'

export interface ContributionNotice {
  policyVersion: string
  summary: string[]
  purposes: Array<{ purpose: 'storage' | 'qa_review' | 'training' | 'commercial' | 'motion_publication'; required: boolean; title: string; description: string }>
}
export async function loadContributionNotice(signal: AbortSignal): Promise<ContributionNotice> {
  const row = await apiRequest<ContributionNotice>('/policies/contribution', { signal, authenticated: false })
  if (!row || typeof row.policyVersion !== 'string' || !row.policyVersion.trim() || !Array.isArray(row.summary) || !row.summary.every(x => typeof x === 'string') || !Array.isArray(row.purposes) || !row.purposes.every(x => x && ['storage', 'qa_review', 'training', 'commercial', 'motion_publication'].includes(x.purpose) && typeof x.required === 'boolean' && typeof x.title === 'string' && typeof x.description === 'string')) throw new Error('Chính sách đóng góp không hợp lệ.')
  if (!['storage', 'qa_review'].every(purpose => row.purposes.some(p => p.purpose === purpose && p.required))) throw new Error('Chính sách còn thiếu mục đích bắt buộc.')
  return row
}
export async function loadContributionUploadConfiguration(signal: AbortSignal): Promise<ContributionUploadConfiguration> {
  const [notice, config] = await Promise.all([loadContributionNotice(signal), apiRequest<{ supportedRegions: string[] }>('/config', { signal, authenticated: false })])
  if (!Array.isArray(config?.supportedRegions) || !config.supportedRegions.every(x => typeof x === 'string')) throw new Error('Chưa tải được vùng ký hiệu hỗ trợ.')
  const map = (purpose: ContributionNotice['purposes'][number]['purpose']) => purpose === 'qa_review' ? 'qa' as const : purpose === 'motion_publication' ? 'motion' as const : purpose
  const policy: ContributionPolicy = { version: notice.policyVersion, text: [...notice.summary, ...notice.purposes.map(p => `${p.title}: ${p.description}`)].join('\n\n'), requiredPurposes: notice.purposes.filter(p => p.required).map(p => map(p.purpose)), availablePurposes: notice.purposes.map(p => map(p.purpose)), supportedRegions: config.supportedRegions }
  return { policy, adapter: contributionUploadBackendAdapter }
}

interface Created { id: string; lifecycleStatus: string; createdAt: string }
interface Presign { uploadUrl: string; mediaId: string; method: string; headers: Record<string, string>; expiresIn: number }
interface UploadAttempt { signature: string; consented: boolean; media?: Presign; uploaded: boolean; expiresAt: number }
const attempts = new Map<string, UploadAttempt>()
function receipt(row: Created): ContributionReceipt {
  if (!row || typeof row.id !== 'string' || !['uploaded', 'in_review', 'accepted', 'rejected'].includes(row.lifecycleStatus) || !Number.isFinite(Date.parse(row.createdAt))) throw new Error('Máy chủ chưa xác nhận video đã gửi. Hãy thử lại cùng lượt gửi.')
  return { id: row.id, status: 'pending', createdAt: row.createdAt }
}
async function signature(submission: ContributionSubmission) {
  if (!globalThis.crypto?.subtle) throw new Error('Cần trình duyệt hỗ trợ kết nối HTTPS để gửi video.')
  const bytes = await crypto.subtle.digest('SHA-256', await submission.video.arrayBuffer())
  const sha256 = Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('')
  return { fingerprint: JSON.stringify([submission.signId, submission.region, submission.policyVersion, submission.consents, sha256]), sha256 }
}
export function uploadPresignedVideo(media: Presign, video: Blob, signal: AbortSignal, progress: (loaded: number, total?: number) => void): Promise<void> {
  signal.throwIfAborted()
  const url = mediaUrl(media.uploadUrl)
  if (media.method !== 'PUT' || !isRecord(media.headers) || !Object.values(media.headers).every(x => typeof x === 'string')) throw new Error('Thông tin tải video không hợp lệ.')
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const abort = () => xhr.abort()
    const finish = (error?: Error) => { signal.removeEventListener('abort', abort); xhr.onload = xhr.onerror = xhr.onabort = xhr.ontimeout = null; xhr.upload.onprogress = null; if (error) reject(error); else resolve() }
    xhr.open('PUT', url); xhr.timeout = 60_000
    // Only signed storage headers, never the app's bearer token or cookies.
    for (const [key, value] of Object.entries(media.headers)) {
      if (!/^(content-type|x-amz-[a-z0-9-]+|x-goog-[a-z0-9-]+)$/i.test(key)) { finish(new Error('Header upload không được hỗ trợ.')); return }
      xhr.setRequestHeader(key, value)
    }
    xhr.upload.onprogress = event => progress(event.loaded, event.lengthComputable ? event.total : undefined)
    xhr.onload = () => finish(xhr.status >= 200 && xhr.status < 300 ? undefined : new Error('Storage chưa nhận video. Kiểm tra kết nối và thử lại.'))
    xhr.onerror = () => finish(new Error('Không tải được video lên storage. Kiểm tra kết nối và CORS.'))
    xhr.ontimeout = () => finish(new Error('Tải video quá lâu. Hãy thử lại.'))
    xhr.onabort = () => finish(new DOMException('Upload aborted', 'AbortError'))
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) { finish(new DOMException('Upload aborted', 'AbortError')); return }
    xhr.send(video)
  })
}
export const contributionUploadBackendAdapter: ContributionUploadAdapter = {
  async submitIdempotently(submission, { signal, onProgress }) {
    const session = await ensureAuthSession()
    const key = `${session.user.id}:${submission.clientRequestId}`
    const signed = await signature(submission); const digest = signed.fingerprint; signal.throwIfAborted()
    let attempt = attempts.get(key)
    if (attempt && attempt.signature !== digest) throw new Error('Nội dung lượt gửi đã thay đổi. Hãy tạo lượt gửi mới.')
    if (!attempt) { attempt = { signature: digest, consented: false, uploaded: false, expiresAt: 0 }; attempts.set(key, attempt); if (attempts.size > 30) attempts.delete(attempts.keys().next().value!) }
    const notice = await loadContributionNotice(signal)
    if (notice.policyVersion !== submission.policyVersion) throw new Error('Chính sách đã thay đổi. Hãy tải lại trước khi gửi.')
    const allowedPurposes = new Set(notice.purposes.map(p => p.purpose))
    const created = await apiRequest<Created>('/contributions', { method: 'POST', body: { signId: submission.signId, clientRequestId: submission.clientRequestId, ...(submission.region === 'unknown' ? {} : { region: submission.region }) }, signal, idempotencyKey: submission.clientRequestId })
    if (!created || typeof created.id !== 'string') throw new Error('Chưa xác nhận được lượt đóng góp.')
    if (created.lifecycleStatus !== 'draft') return receipt(created)
    const path = `/contributions/${encodeURIComponent(created.id)}`
    if (!attempt.consented) {
      await apiRequest(path + '/consents', { method: 'POST', body: { consents: toBackendConsents(submission.consents).consents.filter(item => allowedPurposes.has(item.purpose)), policyVersion: submission.policyVersion }, signal })
      attempt.consented = true
    }
    if (!attempt.uploaded) {
      if (!attempt.media || Date.now() >= attempt.expiresAt) {
        attempt.media = await apiRequest<Presign>(path + '/media/presign', { method: 'POST', body: { contentType: submission.video.type.split(';')[0] || 'video/webm', sizeBytes: submission.video.size }, signal })
        if (typeof attempt.media.mediaId !== 'string' || !Number.isFinite(attempt.media.expiresIn)) throw new Error('Thông tin upload không hợp lệ.')
        attempt.expiresAt = Date.now() + Math.max(0, attempt.media.expiresIn - 10) * 1000
      }
      await uploadPresignedVideo(attempt.media, submission.video, signal, onProgress)
      attempt.uploaded = true
    }
    const done = await apiRequest<Created>(path + '/media/complete', { method: 'POST', body: { mediaId: attempt.media!.mediaId, sha256: signed.sha256 }, signal })
    const result = receipt(done); attempts.delete(key); return result
  },
}

export const contributionReviewBackendAdapter: ContributionReviewAdapter = {
  async getNextTask(excluded, signal) {
    try {
      const rows = await apiRequest<Array<{ id: string }>>('/reviews/queue?limit=50&' + excluded.slice(-100).map(id => 'exclude=' + encodeURIComponent(id)).join('&'), { signal })
      if (!Array.isArray(rows)) throw new Error('Danh sách đánh giá không hợp lệ.')
      for (const row of rows) {
        if (!row || typeof row.id !== 'string' || excluded.includes(row.id)) continue
        try {
          const media = await apiRequest<{ contributionId: string; meaning: string; videoUrl: string }>(`/reviews/${encodeURIComponent(row.id)}/media`, { signal })
          return { id: row.id, contributionId: media.contributionId, meaning: media.meaning, videoUrl: mediaUrl(media.videoUrl) }
        } catch (error) { if (error instanceof ApiError && [404, 409].includes(error.status)) continue; throw error }
      }
      return null
    } catch (error) { if (error instanceof ApiError && error.status === 403) throw new ContributionReviewForbiddenError(); throw error }
  },
  async submitIdempotently(value, signal) {
    const accepted = value.meaningCorrect && value.qualityRating >= 3
    const row = await apiRequest<{ id: string; createdAt: string }>(`/contributions/${encodeURIComponent(value.taskId)}/reviews`, { method: 'POST', signal, idempotencyKey: value.clientRequestId, body: { status: accepted ? 'accepted' : 'rejected', clientRequestId: value.clientRequestId, qualityRating: value.qualityRating, meaningCorrect: value.meaningCorrect, proposedMeaning: value.proposedMeaning, reason: accepted ? null : !value.meaningCorrect ? `Đề xuất nghĩa: ${value.proposedMeaning}` : `Chất lượng ${value.qualityRating}/5` } })
    return { id: row.id, taskId: value.taskId, createdAt: row.createdAt }
  },
}
