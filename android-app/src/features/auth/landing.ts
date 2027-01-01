import { getMyOrganization } from '../settings/subscriptions.api'

/** Trang đầu tiên sau đăng nhập, theo vai trò. */
export async function getLandingPath(role?: string): Promise<string> {
  if (role === 'admin') return '/admin/motions'
  try {
    const organization = await getMyOrganization(AbortSignal.timeout(8_000))
    if (organization?.role === 'owner') return '/company'
    if (organization?.role === 'teacher') return '/teacher/classes'
  } catch {
    // Không tra được tổ chức thì vẫn cho vào trang chủ.
  }
  return '/home'
}
