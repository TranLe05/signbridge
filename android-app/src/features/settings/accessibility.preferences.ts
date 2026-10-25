export const ACCESSIBILITY_STORAGE_KEY =
  'signbridge.accessibility.preferences.v1'

export type AccessibilityTextSize =
  | 'default'
  | 'large'
  | 'extra-large'

export type AccessibilityAvatarSpeed = 0.5 | 1 | 1.5

export interface AccessibilityPreferences {
  readonly showCaptions: boolean
  readonly textSize: AccessibilityTextSize
  readonly avatarSpeed: AccessibilityAvatarSpeed
}

const DEFAULT_PREFERENCES: AccessibilityPreferences = {
  showCaptions: true,
  textSize: 'default',
  avatarSpeed: 1,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPreferences(
  value: unknown,
): value is AccessibilityPreferences {
  return (
    isRecord(value) &&
    typeof value.showCaptions === 'boolean' &&
    (
      value.textSize === 'default' ||
      value.textSize === 'large' ||
      value.textSize === 'extra-large'
    ) &&
    (
      value.avatarSpeed === 0.5 ||
      value.avatarSpeed === 1 ||
      value.avatarSpeed === 1.5
    )
  )
}

export function loadAccessibilityPreferences():
  AccessibilityPreferences {
  try {
    const raw = localStorage.getItem(ACCESSIBILITY_STORAGE_KEY)

    if (!raw) return { ...DEFAULT_PREFERENCES }

    const body: unknown = JSON.parse(raw)

    if (
      isRecord(body) &&
      body.version === 1 &&
      isPreferences(body.preferences)
    ) {
      return {
        showCaptions: body.preferences.showCaptions,
        textSize: body.preferences.textSize,
        avatarSpeed: body.preferences.avatarSpeed,
      }
    }
  } catch {
    // Dùng mặc định nếu chưa đọc được dữ liệu hợp lệ.
  }

  return { ...DEFAULT_PREFERENCES }
}

export function saveAccessibilityPreferences(
  preferences: AccessibilityPreferences,
): void {
  if (!isPreferences(preferences)) {
    throw new Error('Cài đặt không hợp lệ.')
  }

  try {
    localStorage.setItem(
      ACCESSIBILITY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        preferences: {
          showCaptions: preferences.showCaptions,
          textSize: preferences.textSize,
          avatarSpeed: preferences.avatarSpeed,
        },
      }),
    )
  } catch {
    throw new Error(
      'Trình duyệt không lưu được cài đặt. ' +
        'Vui lòng kiểm tra quyền lưu trữ.',
    )
  }
}

export function getAccessibilityFontSize(
  size: AccessibilityTextSize,
): number {
  switch (size) {
    case 'large':
      return 20
    case 'extra-large':
      return 24
    default:
      return 16
  }
}