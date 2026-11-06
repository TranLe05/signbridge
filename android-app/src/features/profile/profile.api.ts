import { AuthExpiredError, ensureAuthSession, getStoredSession, recoverAuthSessionAfter401 } from '../auth/auth.service'

export interface Profile {
  id: string
  email: string
  emailVerified: boolean
  displayName: string | null
  preferredRegion: string | null
}
export interface ProfilePatch {
  displayName?: string | null
  preferredRegion?: 'north' | 'south' | null
}

export class ProfileValidationError extends Error {
  constructor() { super('Vui lòng kiểm tra tên hiển thị và vùng ký hiệu rồi thử lại.'); this.name = 'ProfileValidationError' }
}
export class ProfileSaveUnconfirmedError extends Error {
  constructor(options?: ErrorOptions) {
    super('Chưa xác nhận được việc lưu. Hãy tải lại hồ sơ để kiểm tra trước khi thử lưu lại.', options)
    this.name = 'ProfileSaveUnconfirmedError'
  }
}

export function makeProfilePatch(profile: Profile, displayName: string, region: string): ProfilePatch {
  const name = displayName.trim() || null
  if (name && Array.from(name).length > 120) throw new ProfileValidationError()
  const patch: ProfilePatch = {}
  if (name !== profile.displayName) patch.displayName = name
  const preferredRegion = region || null
  if (preferredRegion !== profile.preferredRegion) {
    if (preferredRegion !== null && preferredRegion !== 'north' && preferredRegion !== 'south') throw new ProfileValidationError()
    patch.preferredRegion = preferredRegion
  }
  return patch
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseProfile(value: unknown): Profile {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id.trim() ||
    typeof value.email !== 'string' || !value.email.trim() ||
    typeof value.emailVerified !== 'boolean' ||
    !(value.displayName === null || typeof value.displayName === 'string') ||
    !(value.preferredRegion === null || typeof value.preferredRegion === 'string')) {
    throw new Error('Thông tin hồ sơ trả về không hợp lệ.')
  }
  return { id: value.id, email: value.email, emailVerified: value.emailVerified,
    displayName: value.displayName, preferredRegion: value.preferredRegion }
}

// Chỉ đồng bộ tên đã được BE xác nhận, không đổi token hoặc tạo lại phiên đã đăng xuất.
function syncDisplayName(profile: Profile): void {
  try {
    const current = getStoredSession()
    if (!current || current.user.id !== profile.id) return
    localStorage.setItem('signbridge.auth.session', JSON.stringify({
      ...current, user: { ...current.user, displayName: profile.displayName },
    }))
  } catch {
    // Lưu DB đã thành công; lỗi cache cục bộ không được báo thành lỗi lưu hồ sơ.
  }
}

async function requestProfile(method: 'GET' | 'PATCH', signal: AbortSignal, patch?: ProfilePatch): Promise<Profile> {
  const base = import.meta.env.VITE_API_BASE_URL?.trim()
  if (!base) throw new Error('Chưa cấu hình địa chỉ máy chủ.')
  if (signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })
  let timedOut = false
  let sent = false
  let responseReceived = false
  let serverAccepted = false
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, 15_000)
  try {
    let session = await ensureAuthSession()
    if (controller.signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
    const send = () => {
      sent = true
      return fetch(`${base.replace(/\/+$/, '')}/me`, {
        method, cache: 'no-store', signal: controller.signal,
        headers: { Accept: 'application/json', Authorization: `${session.tokenType} ${session.accessToken}`,
          ...(method === 'PATCH' ? { 'Content-Type': 'application/json' } : {}) },
        ...(method === 'PATCH' ? { body: JSON.stringify(patch) } : {}),
      })
    }
    let response = await send()
    responseReceived = true
    if (response.status === 401 && method === 'GET') {
      session = await recoverAuthSessionAfter401(session.accessToken)
      if (controller.signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
      response = await send()
    }
    if (response.status === 401) throw new AuthExpiredError()
    if (response.status === 403) throw new Error('Tài khoản không có quyền truy cập hồ sơ.')
    if (response.status === 422) throw new ProfileValidationError()
    if (response.status === 429) throw new Error('Bạn thao tác quá nhiều lần. Vui lòng đợi rồi thử lại.')
    if (!response.ok) {
      if (method === 'PATCH') throw new ProfileSaveUnconfirmedError()
      throw new Error('Không tải được hồ sơ. Vui lòng thử lại.')
    }
    serverAccepted = true
    const body: unknown = await response.json()
    const profile = parseProfile(isRecord(body) && isRecord(body.data) ? body.data.user : null)
    if (profile.id !== session.user.id) throw new Error('Hồ sơ không khớp tài khoản đang đăng nhập.')
    if (controller.signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
    syncDisplayName(profile)
    return profile
  } catch (error) {
    if (signal.aborted) throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
    if (error instanceof AuthExpiredError || error instanceof ProfileValidationError || error instanceof ProfileSaveUnconfirmedError) throw error
    if (method === 'PATCH' && sent && (!responseReceived || serverAccepted || timedOut)) {
      throw new ProfileSaveUnconfirmedError({ cause: error })
    }
    if (timedOut) throw new Error('Máy chủ phản hồi quá lâu. Vui lòng thử lại.', { cause: error })
    if (error instanceof TypeError) throw new Error('Không kết nối được máy chủ. Vui lòng kiểm tra mạng.', { cause: error })
    if (error instanceof SyntaxError) throw new Error('Thông tin hồ sơ trả về không hợp lệ.', { cause: error })
    throw error
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}

export function fetchProfile(signal: AbortSignal): Promise<Profile> {
  return requestProfile('GET', signal)
}

export function updateProfile(patch: ProfilePatch, signal: AbortSignal): Promise<Profile> {
  // Chỉ gửi whitelist; không chuyển tiếp field lạ từ caller sang PATCH /me.
  const clean: ProfilePatch = {}
  if (Object.hasOwn(patch, 'displayName')) {
    if (patch.displayName !== null && typeof patch.displayName !== 'string') throw new ProfileValidationError()
    const name = patch.displayName?.trim() || null
    if (name && Array.from(name).length > 120) throw new ProfileValidationError()
    clean.displayName = name
  }
  if (Object.hasOwn(patch, 'preferredRegion')) {
    if (patch.preferredRegion !== null && patch.preferredRegion !== 'north' && patch.preferredRegion !== 'south') throw new ProfileValidationError()
    clean.preferredRegion = patch.preferredRegion
  }
  if (!Object.keys(clean).length) throw new ProfileValidationError()
  return requestProfile('PATCH', signal, clean)
}
