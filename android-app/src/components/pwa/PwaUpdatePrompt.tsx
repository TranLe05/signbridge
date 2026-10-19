
import { useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'

type UpdateState =
  | 'idle'
  | 'available'
  | 'updating'
  | 'error'

export function PwaUpdatePrompt() {
  const [state, setState] = useState<UpdateState>('idle')

  const updateSWRef = useRef<
    ((reloadPage?: boolean) => Promise<void>) | null
  >(null)

  useEffect(() => {
    let active = true

    const updateSW = registerSW({
      immediate: true,

      onNeedRefresh() {
        if (!active) return

        setState('available')
      },

      onOfflineReady() {
        // Offline shell đã sẵn sàng.
        // Không cần tự động reload.
      },

      onRegisterError(error) {
        console.error(
          'SignBridge PWA registration error:',
          error,
        )

        if (!active) return

        setState('error')
      },
    })

    updateSWRef.current = updateSW

    return () => {
      active = false
      updateSWRef.current = null
    }
  }, [])

  async function applyUpdate() {
    if (state === 'updating') return

    const updateSW = updateSWRef.current

    if (!updateSW) {
      setState('error')
      return
    }

    setState('updating')

    try {
      await updateSW(true)
    } catch (error) {
      console.error(
        'SignBridge PWA update failed:',
        error,
      )

      setState('error')
    }
  }

  if (state === 'idle') {
    return null
  }

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        left: 16,
        right: 16,
        bottom: 16,
        zIndex: 9999,
        maxWidth: 440,
        margin: '0 auto',
        padding: 20,
        borderRadius: 16,
        backgroundColor: '#ffffff',
        color: '#1f2937',
        boxShadow: '0 8px 32px #0003',
        border: '1px solid #e5e7eb',
      }}
    >
      {state === 'error' ? (
        <>
          <h2
            style={{
              fontSize: 18,
              marginTop: 0,
            }}
          >
            Không thể cập nhật SignBridge
          </h2>

          <p>
            Đã xảy ra lỗi khi kiểm tra hoặc
            cài đặt phiên bản mới.
            Bạn có thể thử lại sau.
          </p>

          <button
            type="button"
            onClick={() => setState('idle')}
            style={{
              padding: '10px 16px',
              borderRadius: 10,
              cursor: 'pointer',
            }}
          >
            Đóng
          </button>
        </>
      ) : (
        <>
          <h2
            style={{
              fontSize: 18,
              marginTop: 0,
            }}
          >
            Có phiên bản SignBridge mới
          </h2>

          <p>
            Một phiên bản mới đã sẵn sàng.
            Hãy lưu công việc đang làm trước
            khi cập nhật ứng dụng.
          </p>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              marginTop: 16,
            }}
          >
            <button
              type="button"
              disabled={state === 'updating'}
              onClick={() => void applyUpdate()}
              style={{
                padding: '10px 16px',
                borderRadius: 10,
                border: 'none',
                backgroundColor: '#7c3aed',
                color: '#ffffff',
                fontWeight: 600,
                cursor:
                  state === 'updating'
                    ? 'wait'
                    : 'pointer',
              }}
            >
              {state === 'updating'
                ? 'Đang cập nhật…'
                : 'Cập nhật'}
            </button>

            <button
              type="button"
              disabled={state === 'updating'}
              onClick={() => setState('idle')}
              style={{
                padding: '10px 16px',
                borderRadius: 10,
                border: '1px solid #d1d5db',
                backgroundColor: '#ffffff',
                color: '#374151',
                cursor: 'pointer',
              }}
            >
              Để sau
            </button>
          </div>
        </>
      )}
    </div>
  )
}
