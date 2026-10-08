import type { AuthSession, LoginRequest } from './auth.type'

const SESSION_KEY = 'signbridge.auth.session'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isAuthSession(value: unknown): value is AuthSession {
  if (!isRecord(value) || !isRecord(value.user)) return false

  const user = value.user

  return (
    typeof value.accessToken === 'string' &&
    value.accessToken.length > 0 &&
    typeof value.refreshToken === 'string' &&
    value.refreshToken.length > 0 &&
    typeof value.tokenType === 'string' &&
    typeof value.expiresIn === 'number' &&
    Number.isFinite(value.expiresIn) &&
    value.expiresIn > 0 &&
    typeof user.id === 'string' &&
    typeof user.email === 'string' &&
    (user.displayName === null ||
      typeof user.displayName === 'string') &&
    typeof user.authProvider === 'string' &&
    typeof user.emailVerified === 'boolean' &&
    typeof user.createdAt === 'string'
  )
}

function getLoginError(status: number, body: unknown): string {
  const error = isRecord(body) && isRecord(body.error)
    ? body.error
    : undefined

  if (error?.code === 'INVALID_CREDENTIALS' || status === 401) {
    return 'Email hoặc mật khẩu không đúng.'
  }

  if (error?.code === 'ACCOUNT_DISABLED' || status === 403) {
    return 'Tài khoản không thể đăng nhập. Vui lòng liên hệ hỗ trợ.'
  }

  if (status === 429) {
    return 'Bạn đã thử quá nhiều lần. Vui lòng đợi rồi thử lại.'
  }

  if (status === 422) {
    return 'Dữ liệu đăng nhập không hợp lệ. Vui lòng kiểm tra lại.'
  }

  return 'Dịch vụ đăng nhập đang gặp lỗi. Vui lòng thử lại sau.'
}

export async function login(
  credentials: LoginRequest,
): Promise<AuthSession> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  let response: Response

  try {
    response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}/auth/login`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          email: credentials.email.trim(),
          password: credentials.password,
        }),
        signal: AbortSignal.timeout(15_000),
      },
    )
  } catch {
    throw new Error(
      'Không kết nối được máy chủ. Vui lòng kiểm tra kết nối và thử lại.',
    )
  }

  const body: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(getLoginError(response.status, body))
  }

  if (!isRecord(body) || !isAuthSession(body.data)) {
    throw new Error('Phản hồi đăng nhập từ máy chủ không hợp lệ.')
  }

  try {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        ...body.data,
        expiresAt: Date.now() + body.data.expiresIn * 1000,
      }),
    )
  } catch {
    throw new Error(
      'Trình duyệt không lưu được phiên đăng nhập. Vui lòng kiểm tra quyền lưu trữ.',
    )
  }

  return body.data
}