import { AuthExpiredError, ensureAuthSession, recoverAuthSessionAfter401 } from '../auth/auth.service'
import { validateFeedbackSubmission, type RecognitionFeedbackAdapter, type RecognitionFeedbackSubmission } from './recognition.feedback'

export class FeedbackHttpError extends Error {
  readonly status: number
  constructor(status: number) {
    const messages: Record<number, string> = {
      403: 'Tài khoản không có quyền gửi phản hồi.',
      404: 'Chức năng gửi phản hồi hiện chưa khả dụng.',
      409: 'Phản hồi đang được xử lý đồng thời. Vui lòng thử gửi lại.',
      422: 'Nội dung phản hồi chưa hợp lệ. Vui lòng kiểm tra nhãn sửa rồi gửi lại.',
      429: 'Bạn gửi phản hồi quá nhiều lần. Vui lòng đợi rồi thử lại.',
    }
    super(messages[status] ?? 'Chưa xác nhận được kết quả gửi phản hồi. Vui lòng thử lại.')
    this.name = 'FeedbackHttpError'
    this.status = status
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Giữ retry của một attempt trong cùng tài khoản; không lưu nội dung vào storage.
const requestOwners = new WeakMap<RecognitionFeedbackSubmission, string>()

export const recognitionFeedbackBackendAdapter: RecognitionFeedbackAdapter = {
  async submitIdempotently(submission, signal) {
    validateFeedbackSubmission(submission)
    if (signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
    const base = import.meta.env.VITE_API_BASE_URL?.trim()
    if (!base) throw new Error('Chưa cấu hình địa chỉ máy chủ.')
    const controller = new AbortController()
    const abort = () => controller.abort()
    signal.addEventListener('abort', abort, { once: true })
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; controller.abort() }, 15_000)
    try {
      let session = await ensureAuthSession()
      const owner = requestOwners.get(submission)
      if (owner && owner !== session.user.id) throw new AuthExpiredError()
      requestOwners.set(submission, session.user.id)
      const body = JSON.stringify({
        predictionId: submission.resultId,
        predictedSignId: null,
        label: submission.label,
        confidence: submission.confidence,
        isCorrect: submission.isCorrect,
        correctedLabel: submission.correctedLabel,
        modelVersion: submission.modelVersion,
        preprocessingVersion: submission.preprocessingVersion,
      })
      const send = () => {
        if (controller.signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
        return fetch(`${base.replace(/\/+$/, '')}/recognition/feedback`, {
          method: 'POST', cache: 'no-store', signal: controller.signal,
          headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `${session.tokenType} ${session.accessToken}` },
          body,
        })
      }
      let response = await send()
      if (response.status === 401) {
        const renewed = await recoverAuthSessionAfter401(session.accessToken)
        if (renewed.user.id !== session.user.id) throw new AuthExpiredError()
        session = renewed
        // BE đã từ chối lần đầu; gửi lại đúng body và predictionId sau refresh.
        response = await send()
      }
      if (response.status === 401) throw new AuthExpiredError()
      if (response.status !== 200 && response.status !== 201) throw new FeedbackHttpError(response.status)
      const raw: unknown = await response.json()
      const data = isRecord(raw) ? raw.data : null
      if (!isRecord(data) || typeof data.id !== 'string' || !UUID.test(data.id) ||
        data.predictionId !== submission.resultId || data.isCorrect !== submission.isCorrect || typeof data.created !== 'boolean') {
        throw new Error('Chưa nhận được xác nhận phản hồi hợp lệ. Vui lòng thử gửi lại.')
      }
      if (controller.signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
      // BE không trả createdAt: không tạo timestamp phía client để thay thế.
      return { id: data.id, resultId: submission.resultId }
    } catch (error) {
      if (signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
      if (timedOut) throw new Error('Chưa xác nhận được phản hồi do máy chủ trả lời quá lâu. Bạn có thể thử gửi lại.', { cause: error })
      if (error instanceof TypeError) throw new Error('Chưa xác nhận được phản hồi. Kiểm tra kết nối rồi thử gửi lại.', { cause: error })
      if (error instanceof SyntaxError) throw new Error('Chưa nhận được xác nhận phản hồi hợp lệ. Vui lòng thử gửi lại.', { cause: error })
      throw error
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
  },
}
