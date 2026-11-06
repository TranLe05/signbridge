import { apiEnvelope, apiRequest, isRecord, mediaUrl } from '../../lib/api-client'
export type MotionJobStatus = 'queued' | 'running' | 'ready' | 'published' | 'failed' | 'cancelled'
export interface MotionJob { meaning: string; id: string; contributionId: string; status: MotionJobStatus; region: string; attempts: number; errorCode: string | null; warnings: string[]; motionId: string | null }
export interface AdminVideo { id: string; signId: string; meaning: string; region: string; status: string; motionConsent: boolean; ownVideo: boolean; job: MotionJob | null }
export interface AdminPage<T> { items: T[]; page: number; totalPages: number }
async function page<T>(path: string, signal: AbortSignal): Promise<AdminPage<T>> {
  const body = await apiEnvelope(path, { signal })
  if (!isRecord(body.data) || !Array.isArray(body.data.items) || !isRecord(body.meta) || typeof body.meta.page !== 'number' || typeof body.meta.totalPages !== 'number') throw new Error('Danh sách quản trị không hợp lệ.')
  return { items: body.data.items as T[], page: body.meta.page, totalPages: body.meta.totalPages }
}
export const listAdminVideos = (status: string, q: string, region: string, current: number, signal: AbortSignal) => page<AdminVideo>('/admin/contributions?' + new URLSearchParams({ status, q, ...(region ? { region } : {}), page: String(current), pageSize: '20' }), signal)
export const listMotionJobs = (status: string, current: number, signal: AbortSignal) => page<MotionJob>('/admin/motion-jobs?' + new URLSearchParams({ ...(status ? { status } : {}), page: String(current), pageSize: '20' }), signal)
export const queueMotionJob = (contributionId: string, region: string, clientRequestId: string) => apiRequest<MotionJob>('/admin/motion-jobs', { method: 'POST', body: { contributionId, region, clientRequestId } })
export const updateMotionJob = (id: string, action: 'publish' | 'retry' | 'cancel') => apiRequest<MotionJob>(`/admin/motion-jobs/${encodeURIComponent(id)}/${action}`, { method: 'POST', ...(action === 'publish' ? { body: { confirmed: true } } : {}) })
export async function previewAdminVideo(id: string, signal: AbortSignal) { const row = await apiRequest<{ videoUrl: string }>(`/admin/contributions/${encodeURIComponent(id)}/media`, { signal }); return mediaUrl(row.videoUrl) }
export async function previewMotionJob(id: string, signal: AbortSignal) { const row = await apiRequest<{ poseUrl: string; signId: string; meaning: string }>(`/admin/motion-jobs/${encodeURIComponent(id)}/preview`, { signal }); return { ...row, poseUrl: mediaUrl(row.poseUrl) } }
export const reviewAdminVideo = (id: string, status: 'accepted' | 'rejected', clientRequestId: string, reason: string) => apiRequest(`/admin/contributions/${encodeURIComponent(id)}/review`, { method: 'POST', body: { status, clientRequestId, reason: reason.trim() || null } })
export const loadStaffRole = (signal: AbortSignal) => apiRequest<{ user: { role: string } }>('/me', { signal })

export interface AdminOrganization { id: string; name: string; contactEmail: string | null; seatsUsed: number }
export interface OrganizationContract { id: string; planId: string; seatLimit: number; startsAt: string; endsAt: string; status: string; amount: number; proposalRef: string | null; scopeNotes: string | null }
export const listAdminOrganizations = (q: string, current: number, signal: AbortSignal) => page<AdminOrganization>('/admin/organizations?' + new URLSearchParams({ q, page: String(current) }), signal)
export const listOrganizationContracts = (id: string, signal: AbortSignal) => apiRequest<OrganizationContract[]>(`/admin/organizations/${encodeURIComponent(id)}/subscriptions`, { signal })
export const activateOrganizationContract = (id: string, body: { planId: string; seatLimit: number; days: number; amount: number; proposalRef: string; scopeNotes: string }) => apiRequest(`/admin/organizations/${encodeURIComponent(id)}/subscriptions`, { method: 'POST', body })

export interface TranslationReviewItem { id: string; sourceText: string; proposedGloss: string; status: string; ownProposal: boolean; votes: number; reviewedGloss: string | null }
export const listTranslationReviews = (status: string, current: number, signal: AbortSignal) => page<TranslationReviewItem>('/review/translation-proposals?' + new URLSearchParams({ status, page: String(current) }), signal)
export const decideTranslationReview = (id: string, decision: 'approved' | 'rejected', gloss: string, notes: string) => apiRequest(`/review/translation-proposals/${encodeURIComponent(id)}/review`, { method: 'POST', body: { decision, gloss, notes: notes.trim() || null, confirmed: true } })
