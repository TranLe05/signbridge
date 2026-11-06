// Giữ giới hạn nhập liệu 200 ký tự đang có trong giao diện.
export const TEXT_TO_SIGN_MAX_LENGTH = 200

export type TextToSignTokenStatus =
  | 'resolved'
  | 'unknown_token'
  | 'missing_sign'
  | 'missing_motion'

export interface TextToSignToken {
  token: string
  status: TextToSignTokenStatus
  signId: string | null
  signName: string | null
  motionIds: string[]
}

export interface TextToSignResult {
  sourceText: string
  sequence: TextToSignToken[]
}

export interface TextToSignAdapter {
  /**
   * Giao diện nội bộ FE, không phải schema HTTP của BE.
   *
   * Adapter ánh xạ kết quả thật từ nguồn xử lý:
   * - Giữ thứ tự sequence.
   * - Phân biệt token không xác định, thiếu sign, thiếu motion.
   * - Không tạo sign/motion thay thế giả.
   * - Hỗ trợ AbortSignal.
   */
  resolve(
    text: string,
    signal: AbortSignal,
  ): Promise<TextToSignResult>
}

export class TextToSignUnavailableError extends Error {
  constructor() {
    super('Chức năng chuyển văn bản thành ký hiệu chưa sẵn sàng.')
    this.name = 'TextToSignUnavailableError'
  }
}

let textToSignAdapter: TextToSignAdapter | null = null

export function configureTextToSignAdapter(
  adapter: TextToSignAdapter | null,
): void {
  textToSignAdapter = adapter
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isNonEmptyString(value)
}

function isToken(value: unknown): value is TextToSignToken {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.token) ||
    !isNullableString(value.signId) ||
    !isNullableString(value.signName) ||
    !Array.isArray(value.motionIds) ||
    !value.motionIds.every(isNonEmptyString)
  ) {
    return false
  }

  switch (value.status) {
    case 'resolved':
      return (
        isNonEmptyString(value.signId) &&
        isNonEmptyString(value.signName) &&
        value.motionIds.length > 0
      )

    case 'missing_motion':
      return (
        isNonEmptyString(value.signId) &&
        isNonEmptyString(value.signName) &&
        value.motionIds.length === 0
      )

    case 'unknown_token':
    case 'missing_sign':
      return (
        value.signId === null &&
        value.signName === null &&
        value.motionIds.length === 0
      )

    default:
      return false
  }
}

function isResult(value: unknown): value is TextToSignResult {
  return (
    isRecord(value) &&
    isNonEmptyString(value.sourceText) &&
    Array.isArray(value.sequence) &&
    value.sequence.every(isToken)
  )
}

export async function resolveTextToSign(
  text: string,
  signal: AbortSignal,
): Promise<TextToSignResult> {
  const normalizedText = text.trim()

  if (
    !normalizedText ||
    normalizedText.length > TEXT_TO_SIGN_MAX_LENGTH
  ) {
    throw new Error('Nội dung văn bản không hợp lệ.')
  }

  if (signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError')
  }

  const adapter = textToSignAdapter

  if (!adapter) {
    throw new TextToSignUnavailableError()
  }

  const result: unknown = await adapter.resolve(
    normalizedText,
    signal,
  )

  if (signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError')
  }

  if (
    !isResult(result) ||
    result.sourceText !== normalizedText
  ) {
    throw new Error('Kết quả chuyển văn bản không hợp lệ.')
  }

  return {
    sourceText: result.sourceText,
    sequence: result.sequence.map((item) => ({
      ...item,
      motionIds: [...item.motionIds],
    })),
  }
}