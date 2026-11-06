import type {
  AuthSession,
  AuthUser,
  LoginRequest,
} from './auth.type'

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
export interface RegisterRequest {
  accountType: 'personal' | 'business'
  billingCycle: 'monthly' | 'yearly'
  organizationName?: string
  displayName: string
  email: string
  password: string
}

export async function register(
  credentials: RegisterRequest,
): Promise<void> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  let response: Response

  try {
    response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}/auth/register`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          displayName: credentials.displayName.trim(),
          email: credentials.email.trim(),
          password: credentials.password,
          accountType: credentials.accountType,
          billingCycle: credentials.billingCycle,
          organizationName: credentials.accountType === 'business' ? credentials.organizationName?.trim() : undefined,
        }),
        signal: AbortSignal.timeout(15_000),
      },
    )
  } catch {
    throw new Error(
      'Không kết nối được máy chủ. Vui lòng thử lại.',
    )
  }

  const body: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    if (response.status === 409) {
      throw new Error(
        'Email này đã được sử dụng. Vui lòng đăng nhập.',
      )
    }

    if (response.status === 429) {
      throw new Error(
        'Bạn đã thử quá nhiều lần. Vui lòng đợi rồi thử lại.',
      )
    }

    if (response.status === 422) {
      throw new Error(
        'Thông tin đăng ký không hợp lệ. Vui lòng kiểm tra lại.',
      )
    }

    throw new Error(
      'Không thể đăng ký lúc này. Vui lòng thử lại sau.',
    )
  }

  if (
    !isRecord(body) ||
    !isRecord(body.data) ||
    !isRecord(body.data.user) ||
    typeof body.data.user.id !== 'string' ||
    typeof body.data.user.email !== 'string'
  ) {
    throw new Error(
      'Phản hồi đăng ký từ máy chủ không hợp lệ.',
    )
  }
}
export interface StoredAuthSession extends AuthSession {
  expiresAt: number
}

export function getStoredSession(): StoredAuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null

    const session: unknown = JSON.parse(raw)

    if (
      !isAuthSession(session) ||
      !isRecord(session) ||
      typeof session.expiresAt !== 'number' ||
      !Number.isFinite(session.expiresAt)
    ) {
      localStorage.removeItem(SESSION_KEY)
      return null
    }

    return {
      ...session,
      expiresAt: session.expiresAt,
    }
  } catch {
    return null
  }
}
export class AuthExpiredError extends Error {
  constructor() {
    super('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')
    this.name = 'AuthExpiredError'
  }
}

let refreshPromise: Promise<StoredAuthSession> | null = null

async function refreshStoredSession(
  session: StoredAuthSession,
): Promise<StoredAuthSession> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  let response: Response

  try {
    response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}/auth/refresh`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          refreshToken: session.refreshToken,
        }),
        signal: AbortSignal.timeout(15_000),
      },
    )
  } catch {
    throw new Error(
      'Không thể kiểm tra phiên đăng nhập. Vui lòng thử lại.',
    )
  }

  const body: unknown = await response.json().catch(() => null)

  // Không thay đổi phiên nếu người dùng đã đăng nhập tài khoản khác
  // hoặc đã xóa phiên trong lúc request đang chạy.
  if (
    getStoredSession()?.refreshToken !== session.refreshToken
  ) {
    throw new Error(
      'Phiên đăng nhập đã thay đổi. Vui lòng tải lại trang.',
    )
  }

  if (response.status === 401 || response.status === 403) {
    try {
      localStorage.removeItem(SESSION_KEY)
    } catch {
      // Vẫn báo hết phiên nếu trình duyệt không cho sửa storage.
    }

    throw new AuthExpiredError()
  }

  if (!response.ok) {
    throw new Error(
      response.status === 429
        ? 'Bạn đã thử quá nhiều lần. Vui lòng đợi rồi thử lại.'
        : 'Chưa thể khôi phục phiên đăng nhập. Vui lòng thử lại.',
    )
  }

  if (!isRecord(body) || !isAuthSession(body.data)) {
    throw new Error(
      'Phản hồi khôi phục phiên không hợp lệ.',
    )
  }

  const renewedSession: StoredAuthSession = {
    ...body.data,
    expiresAt: Date.now() + body.data.expiresIn * 1000,
  }

  try {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify(renewedSession),
    )
  } catch {
    throw new Error(
      'Trình duyệt không lưu được phiên đăng nhập mới.',
    )
  }

  return renewedSession
}

export async function ensureAuthSession(): Promise<StoredAuthSession> {
  if (refreshPromise) return refreshPromise

  const session = getStoredSession()

  if (!session) {
    throw new AuthExpiredError()
  }

  // Refres ]h trước thời điểm hết hạn 30 giây.
  if (session.expiresAt > Date.now() + 30_000) {
    return session
  }

  refreshPromise = refreshStoredSession(session)

  try {
    return await refreshPromise
  } finally {
    refreshPromise = null
  }
}
/**
 * Phục hồi phiên khi API trả về HTTP 401
 * dù access token trên trình duyệt chưa hết hạn.
 *
 * Không xóa phiên khi refresh gặp lỗi mạng.
 * Chỉ xem phiên hết hạn khi Backend từ chối
 * refresh token hoặc phiên đã bị xóa.
 */
export async function recoverAuthSessionAfter401(
  failedAccessToken: string,
): Promise<StoredAuthSession> {
  if (!failedAccessToken.trim()) {
    throw new AuthExpiredError()
  }

  // Nếu request khác đang refresh thì dùng chung kết quả.
  if (refreshPromise) {
    const renewed = await refreshPromise

    if (renewed.accessToken === failedAccessToken) {
      throw new AuthExpiredError()
    }

    return renewed
  }

  const session = getStoredSession()

  if (!session) {
    throw new AuthExpiredError()
  }

  // Nếu request khác đã đổi access token thành công,
  // dùng phiên mới mà không refresh thêm lần nữa.
  if (session.accessToken !== failedAccessToken) {
    return session
  }

  refreshPromise = refreshStoredSession(session)

  try {
    const renewed = await refreshPromise

    if (renewed.accessToken === failedAccessToken) {
      throw new AuthExpiredError()
    }

    return renewed
  } finally {
    refreshPromise = null
  }
}
export async function logout(): Promise<void> {
  let session: StoredAuthSession

  try {
    session = await ensureAuthSession()
  } catch (error) {
    if (error instanceof AuthExpiredError) {
      localStorage.removeItem(SESSION_KEY)
      return
    }

    throw error
  }

  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  let response: Response

  try {
    response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}/auth/logout`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `${session.tokenType} ${session.accessToken}`,
        },
        body: JSON.stringify({
          refreshToken: session.refreshToken,
          allDevices: false,
        }),
        signal: AbortSignal.timeout(15_000),
      },
    )
  } catch {
    throw new Error(
      'Không kết nối được máy chủ để đăng xuất. Vui lòng thử lại.',
    )
  }

  if (!response.ok) {
    throw new Error(
      'Không thể đăng xuất lúc này. Vui lòng thử lại.',
    )
  }

  if (
    getStoredSession()?.refreshToken !== session.refreshToken
  ) {
    throw new Error(
      'Phiên đăng nhập đã thay đổi. Vui lòng tải lại trang.',
    )
  }

  try {
    localStorage.removeItem(SESSION_KEY)
  } catch {
    throw new Error(
      'Không xóa được phiên trên trình duyệt. Vui lòng thử lại.',
    )
  }
}
export async function forgotPassword(email: string): Promise<void> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  let response: Response

  try {
    response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}/auth/forgot-password`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ email: email.trim() }),
        signal: AbortSignal.timeout(15_000),
      },
    )
  } catch {
    throw new Error(
      'Không kết nối được máy chủ. Vui lòng thử lại.',
    )
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error(
        'Bạn đã gửi quá nhiều yêu cầu. Vui lòng đợi rồi thử lại.',
      )
    }

    if (response.status === 422) {
      throw new Error('Vui lòng kiểm tra lại địa chỉ email.')
    }

    throw new Error(
      'Chưa thể xử lý yêu cầu. Vui lòng thử lại sau.',
    )
  }

  const body: unknown = await response.json().catch(() => null)

  if (
    !isRecord(body) ||
    !isRecord(body.data) ||
    typeof body.data.message !== 'string'
  ) {
    throw new Error('Phản hồi từ máy chủ không hợp lệ.')
  }
}
export class ResetPasswordTokenError extends Error {
  constructor() {
    super(
      'Liên kết không hợp lệ, đã được sử dụng hoặc đã hết hạn.',
    )
    this.name = 'ResetPasswordTokenError'
  }
}

export async function resetPassword(
  token: string,
  newPassword: string,
): Promise<void> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  let response: Response

  try {
    response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}/auth/reset-password`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ token, newPassword }),
        signal: AbortSignal.timeout(15_000),
      },
    )
  } catch {
    throw new Error(
      'Không kết nối được máy chủ. Vui lòng thử lại.',
    )
  }

  const body: unknown = await response.json().catch(() => null)
  const error =
    isRecord(body) && isRecord(body.error)
      ? body.error
      : undefined

  if (!response.ok) {
    if (error?.code === 'INVALID_TOKEN') {
      throw new ResetPasswordTokenError()
    }

    if (response.status === 429) {
      throw new Error(
        'Bạn đã thử quá nhiều lần. Vui lòng đợi rồi thử lại.',
      )
    }

    if (response.status === 422) {
      throw new Error(
        'Mật khẩu không hợp lệ. Vui lòng kiểm tra lại.',
      )
    }

    throw new Error(
      'Không thể đặt lại mật khẩu. Vui lòng thử lại sau.',
    )
  }

  if (
    !isRecord(body) ||
    !isRecord(body.data) ||
    typeof body.data.message !== 'string'
  ) {
    throw new Error('Phản hồi từ máy chủ không hợp lệ.')
  }
}
export async function getCurrentUser(): Promise<AuthUser> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  const session = await ensureAuthSession()

  let response: Response

  try {
    response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}/auth/me`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `${session.tokenType} ${session.accessToken}`,
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      },
    )
  } catch {
    throw new Error(
      'Không tải được thông tin tài khoản. Vui lòng thử lại.',
    )
  }

  if (response.status === 401) {
    throw new AuthExpiredError()
  }

  if (!response.ok) {
    throw new Error(
      response.status === 403
        ? 'Tài khoản không được phép truy cập.'
        : 'Chưa thể tải thông tin tài khoản. Vui lòng thử lại.',
    )
  }

  const body: unknown = await response.json().catch(() => null)

  if (
    !isRecord(body) ||
    !isRecord(body.data) ||
    !isRecord(body.data.user)
  ) {
    throw new Error('Thông tin tài khoản trả về không hợp lệ.')
  }

  const user = body.data.user

  if (
    typeof user.id !== 'string' ||
    typeof user.email !== 'string' ||
    !(
      user.displayName === null ||
      typeof user.displayName === 'string'
    ) ||
    typeof user.authProvider !== 'string' ||
    typeof user.emailVerified !== 'boolean' ||
    typeof user.createdAt !== 'string'
  ) {
    throw new Error('Thông tin tài khoản trả về không hợp lệ.')
  }

  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    authProvider: user.authProvider,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
  }
}
export async function loginWithGoogle(
  idToken: string,
): Promise<AuthSession> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  if (!idToken.trim()) {
    throw new Error('Google chưa trả về thông tin đăng nhập.')
  }

  let response: Response

  try {
    response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}/auth/google`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(15_000),
      },
    )
  } catch {
    throw new Error(
      'Không kết nối được máy chủ. Vui lòng thử lại.',
    )
  }

  const body: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error(
        'Thông tin Google không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.',
      )
    }

    if (response.status === 403) {
      throw new Error(
        'Tài khoản không được phép đăng nhập.',
      )
    }

    if (response.status === 409) {
      throw new Error(
        'Email đã liên kết với phương thức đăng nhập khác. Vui lòng dùng phương thức đã đăng ký.',
      )
    }

    if (response.status === 429) {
      throw new Error(
        'Bạn đã thử quá nhiều lần. Vui lòng đợi rồi thử lại.',
      )
    }

    throw new Error(
      'Chưa thể đăng nhập Google. Vui lòng thử lại sau.',
    )
  }

  if (!isRecord(body) || !isAuthSession(body.data)) {
    throw new Error(
      'Phản hồi đăng nhập Google từ máy chủ không hợp lệ.',
    )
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
      'Trình duyệt không lưu được phiên đăng nhập.',
    )
  }

  return body.data
}
