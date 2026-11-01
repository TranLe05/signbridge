import { useEffect, useState } from 'react'
import { Captions, Gauge, Type } from 'lucide-react'
import { SelectControl } from '../../../components/forms/SelectControl'
import { SettingsSubpage } from '../components/SettingsSubpage'
import { ACCESSIBILITY_STORAGE_KEY, getAccessibilityFontSize, loadAccessibilityPreferences, saveAccessibilityPreferences, type AccessibilityPreferences } from '../accessibility.preferences'

export function DisplaySettingsPage() {
  const [preferences, setPreferences] = useState(loadAccessibilityPreferences)
  const [preferencesError, setPreferencesError] = useState('')

  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (
        event.key === ACCESSIBILITY_STORAGE_KEY ||
        event.key === null
      ) {
        setPreferences(loadAccessibilityPreferences())
        setPreferencesError('')
      }
    }

    window.addEventListener('storage', handleStorage)

    return () => {
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  function updatePreferences(next: AccessibilityPreferences) {
    try {
      saveAccessibilityPreferences(next)
      setPreferences(next)
      setPreferencesError('')
    } catch {
      setPreferencesError(
        'Trình duyệt không lưu được cài đặt. ' +
          'Vui lòng kiểm tra quyền lưu trữ rồi thử lại.',
      )
    }
  }

  return (
    <SettingsSubpage title="Hiển thị và phát lại">
        <section
          className="settings-section"
          aria-labelledby="accessibility-title"
        >
          <h2 id="accessibility-title">Tùy chỉnh trên thiết bị này</h2>

          <div className="settings-list">
            <button
              className="setting-item setting-item--button"
              type="button"
              aria-pressed={preferences.showCaptions}
              onClick={() =>
                updatePreferences({
                  ...preferences,
                  showCaptions: !preferences.showCaptions,
                })
              }
            >
              <span className="setting-item__icon" aria-hidden="true">
                <Captions size={19} />
              </span>
              <span className="setting-item__content">
                <strong>Hiển thị phụ đề</strong>
                <small>Lưu trên thiết bị đang dùng</small>
              </span>
              <span className="setting-item__value">
                {preferences.showCaptions ? 'Bật' : 'Tắt'}
              </span>
            </button>

            <div className="setting-item">
              <span className="setting-item__icon" aria-hidden="true">
                <Type size={19} />
              </span>
              <label
                className="setting-item__content"
                htmlFor="settings-text-size"
              >
                <strong>Cỡ chữ</strong>
                <small>Cỡ chữ nội dung và phụ đề</small>
              </label>
              <SelectControl
                id="settings-text-size"
                label="Cỡ chữ"
                value={preferences.textSize}
                options={[
                  { value: 'default', label: 'Mặc định' },
                  { value: 'large', label: 'Lớn' },
                  { value: 'extra-large', label: 'Rất lớn' },
                ]}
                onChange={value => {
                  if (value === 'default' || value === 'large' || value === 'extra-large') {
                    updatePreferences({ ...preferences, textSize: value })
                  }
                }}
              />
            </div>

            <div className="setting-item">
              <span className="setting-item__icon" aria-hidden="true">
                <Gauge size={19} />
              </span>
              <label
                className="setting-item__content"
                htmlFor="settings-avatar-speed"
              >
                <strong>Tốc độ avatar</strong>
                <small>Tốc độ phát mặc định</small>
              </label>
              <SelectControl
                id="settings-avatar-speed"
                label="Tốc độ avatar"
                value={String(preferences.avatarSpeed)}
                options={[
                  { value: '0.5', label: '0.5×' },
                  { value: '1', label: '1×' },
                  { value: '1.5', label: '1.5×' },
                ]}
                onChange={value => {
                  const speed = Number(value)
                  if (speed === 0.5 || speed === 1 || speed === 1.5) {
                    updatePreferences({ ...preferences, avatarSpeed: speed })
                  }
                }}
              />
            </div>
          </div>

          <p
            aria-label="Xem trước cỡ chữ"
            style={{
              padding: 12,
              borderRadius: 10,
              background: '#edf3f1',
              color: '#102321',
              fontSize: getAccessibilityFontSize(preferences.textSize),
              lineHeight: 1.6,
            }}
          >
            Xem trước cỡ chữ
          </p>

          {preferencesError && (
            <p role="alert" style={{ color: '#b91c1c', fontSize: 14 }}>
              {preferencesError}
            </p>
          )}
        </section>

    </SettingsSubpage>
  )
}
