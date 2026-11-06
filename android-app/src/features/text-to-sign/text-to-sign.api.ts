import type {
  TextToSignAdapter,
  TextToSignResult,
  TextToSignToken,
} from './text-to-sign.service'

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function hasString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function invalidResponse(): Error {
  return new Error(
    'Phản hồi chuyển văn bản từ máy chủ không hợp lệ.',
  )
}

function parseToken(value: unknown): TextToSignToken {
  if (!isRecord(value) || !hasString(value.text)) {
    throw invalidResponse()
  }

  switch (value.status) {
    case 'resolved': {
      if (
        !hasString(value.signId) ||
        !hasString(value.word) ||
        !isRecord(value.motion) ||
        !hasString(value.motion.id) ||
        value.motion.signId !== value.signId
      ) {
        throw invalidResponse()
      }

      return {
        token: value.text,
        status: 'resolved',
        signId: value.signId,
        signName: value.word,
        motionIds: [value.motion.id],
      }
    }

    case 'missing_motion': {
      if (
        !hasString(value.signId) ||
        !hasString(value.word) ||
        value.motion !== null
      ) {
        throw invalidResponse()
      }

      return {
        token: value.text,
        status: 'missing_motion',
        signId: value.signId,
        signName: value.word,
        motionIds: [],
      }
    }

    case 'unknown_token':
    case 'missing_sign': {
      if (
        value.signId !== null ||
        value.word !== null ||
        value.motion !== null
      ) {
        throw invalidResponse()
      }

      return {
        token: value.text,
        status: value.status,
        signId: null,
        signName: null,
        motionIds: [],
      }
    }

    default:
      throw invalidResponse()
  }
}

export function parseTextToSignResponse(
  body: unknown,
  requestedText: string,
): TextToSignResult {
  if (!isRecord(body) || !isRecord(body.data)) {
    throw invalidResponse()
  }

  const data = body.data

  if (
    data.text !== requestedText ||
    !Array.isArray(data.tokens) ||
    !Array.isArray(data.sequence) ||
    !isRecord(data.summary)
  ) {
    throw invalidResponse()
  }

  const tokens = data.tokens.map(parseToken)

  const resolved = tokens.filter(
    (token) => token.status === 'resolved',
  )

  // Kiểm tra mảng motion của BE khớp đúng thứ tự token resolved.
  if (data.sequence.length !== resolved.length) {
    throw invalidResponse()
  }

  for (let index = 0; index < resolved.length; index += 1) {
    const motion: unknown = data.sequence[index]
    const token = resolved[index]

    if (
      !isRecord(motion) ||
      motion.id !== token.motionIds[0] ||
      motion.signId !== token.signId
    ) {
      throw invalidResponse()
    }
  }

  const expectedSummary = {
    total: tokens.length,
    resolved: resolved.length,
    unknownToken: tokens.filter(
      (token) => token.status === 'unknown_token',
    ).length,
    missingSign: tokens.filter(
      (token) => token.status === 'missing_sign',
    ).length,
    missingMotion: tokens.filter(
      (token) => token.status === 'missing_motion',
    ).length,
    complete:
      tokens.length > 0 &&
      resolved.length === tokens.length,
  }

  for (const [key, expected] of Object.entries(expectedSummary)) {
    if (data.summary[key] !== expected) {
      throw invalidResponse()
    }
  }

  return {
    sourceText: requestedText,
    // Older deployed APIs may resolve accented homographs through a loose
    // match. Keep the token visible, but never play another word's motion.
    sequence: tokens.map(token => {
      if (!token.signName) return token
      const key = (text: string) => text.normalize('NFC').toLocaleLowerCase('vi-VN').trim()
      const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
      const source = key(token.token), target = key(token.signName)
      if (source !== fold(source) && source !== target && fold(source) === fold(target)) {
        return { ...token, status: 'unknown_token' as const, signId: null, signName: null, motionIds: [] }
      }
      return token
    }),
  }
}

export const textToSignBackendAdapter: TextToSignAdapter = {
  async resolve(text, signal): Promise<TextToSignResult> {
    signal.throwIfAborted()

    const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

    if (!baseUrl) {
      throw new Error('Chưa cấu hình địa chỉ API.')
    }

    const requestSignal = AbortSignal.any([
      signal,
      AbortSignal.timeout(15_000),
    ])

    let response: Response

    try {
      response = await fetch(
        `${baseUrl.replace(/\/+$/, '')}/text-to-sign/sequence`,
        {
          method: 'POST',
          signal: requestSignal,
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ text }),
        },
      )
    } catch {
      signal.throwIfAborted()

      if (requestSignal.aborted) {
        throw new Error(
          'Máy chủ phản hồi quá lâu. Vui lòng thử lại.',
        )
      }

      throw new Error(
        'Không kết nối được máy chủ chuyển văn bản.',
      )
    }

    signal.throwIfAborted()

    if (!response.ok) {
      if (response.status === 404) {
        throw new Error(
          'API chuyển văn bản chưa có tại máy chủ đang cấu hình.',
        )
      }

      if (response.status === 429) {
        throw new Error(
          'Bạn đã gửi quá nhiều yêu cầu. Vui lòng đợi rồi thử lại.',
        )
      }

      if (response.status === 422) {
        throw new Error(
          'Nội dung gửi lên không hợp lệ. Vui lòng kiểm tra lại.',
        )
      }

      throw new Error(
        'Dịch vụ chuyển văn bản đang gặp lỗi. Vui lòng thử lại.',
      )
    }

    let body: unknown

    try {
      body = await response.json()
    } catch {
      signal.throwIfAborted()

      throw new Error(
        'Không đọc được phản hồi từ máy chủ.',
      )
    }

    requestSignal.throwIfAborted()

    return parseTextToSignResponse(body, text)
  },
}