import { useEffect, useRef, useState } from 'react'

interface CredentialResponse {
  credential?: string
}

interface GoogleIdentityApi {
  initialize(options: {
    client_id: string
    callback: (response: CredentialResponse) => void
    auto_select: boolean
    ux_mode: 'popup'
  }): void

  renderButton(
    container: HTMLElement,
    options: {
      type: 'standard'
      theme: 'outline'
      size: 'large'
      text: 'continue_with'
      shape: 'rectangular'
      locale: string
    },
  ): void
}

interface GoogleWindow extends Window {
  google?: {
    accounts: {
      id: GoogleIdentityApi
    }
  }
}

interface GoogleSignInButtonProps {
  disabled?: boolean
  onCredential: (credential: string) => void
  onError: (message: string) => void
}

let scriptPromise: Promise<GoogleIdentityApi> | null = null
let initializedClientId: string | null = null

let credentialHandler:
  | ((response: CredentialResponse) => void)
  | null = null

function getGoogleApi(): GoogleIdentityApi | undefined {
  return (window as GoogleWindow).google?.accounts.id
}

function loadGoogleApi(): Promise<GoogleIdentityApi> {
  const existing = getGoogleApi()

  if (existing) {
    return Promise.resolve(existing)
  }

  if (scriptPromise) {
    return scriptPromise
  }

  const pending = new Promise<GoogleIdentityApi>(
    (resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true

      const timeout = window.setTimeout(fail, 15_000)

      function fail() {
        window.clearTimeout(timeout)

        script.onload = null
        script.onerror = null
        script.remove()

        reject(
          new Error(
            'Không tải được Google. Vui lòng kiểm tra kết nối rồi thử lại.',
          ),
        )
      }

      script.onload = () => {
        const api = getGoogleApi()

        if (!api) {
          fail()
          return
        }

        window.clearTimeout(timeout)

        script.onload = null
        script.onerror = null

        resolve(api)
      }

      script.onerror = fail
      document.head.appendChild(script)
    },
  )

  scriptPromise = pending

  void pending.catch(() => {
    if (scriptPromise === pending) {
      scriptPromise = null
    }
  })

  return pending
}

export function GoogleSignInButton({
  disabled = false,
  onCredential,
  onError,
}: GoogleSignInButtonProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  const callbacksRef = useRef({
    disabled,
    onCredential,
    onError,
  })

  const [attempt, setAttempt] = useState(0)

  const [status, setStatus] = useState<
    'loading' | 'ready' | 'error'
  >('loading')

  useEffect(() => {
    callbacksRef.current = {
      disabled,
      onCredential,
      onError,
    }
  }, [disabled, onCredential, onError])

  useEffect(() => {
    const element = containerRef.current

    if (!element) return

    // Biến này luôn là HTMLDivElement trong các hàm bên dưới.
    const container: HTMLDivElement = element

    let cancelled = false

    const handler = (response: CredentialResponse) => {
      if (cancelled || callbacksRef.current.disabled) {
        return
      }

      if (!response.credential) {
        callbacksRef.current.onError(
          'Google chưa trả về thông tin đăng nhập.',
        )
        return
      }

      callbacksRef.current.onCredential(response.credential)
    }

    credentialHandler = handler

    async function start() {
      try {
        const clientId =
          import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()

        if (
          !clientId ||
          !clientId.endsWith('.apps.googleusercontent.com')
        ) {
          throw new Error(
            'Chưa cấu hình Google Client ID hợp lệ cho ứng dụng.',
          )
        }

        const api = await loadGoogleApi()

        if (cancelled) return

        if (
          initializedClientId &&
          initializedClientId !== clientId
        ) {
          throw new Error(
            'Cấu hình Google đã thay đổi. Vui lòng tải lại trang.',
          )
        }

        if (!initializedClientId) {
          api.initialize({
            client_id: clientId,
            auto_select: false,
            ux_mode: 'popup',
            callback: (response) => {
              credentialHandler?.(response)
            },
          })

          initializedClientId = clientId
        }

        container.replaceChildren()

        api.renderButton(container, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          locale: 'vi',
        })

        setStatus('ready')
      } catch (error) {
        if (cancelled) return

        setStatus('error')

        callbacksRef.current.onError(
          error instanceof Error
            ? error.message
            : 'Không thể khởi tạo đăng nhập Google.',
        )
      }
    }

    void start()

    return () => {
      cancelled = true

      if (credentialHandler === handler) {
        credentialHandler = null
      }

      container.replaceChildren()
    }
  }, [attempt])

  return (
    <div aria-busy={status === 'loading' || disabled}>
      <div ref={containerRef} />

      {status === 'loading' && (
        <p role="status">Đang tải Google…</p>
      )}

      {status === 'error' && (
        <button
          className="text-button"
          type="button"
          disabled={disabled}
          onClick={() => {
            setStatus('loading')
            setAttempt((current) => current + 1)
          }}
        >
          Tải lại nút Google
        </button>
      )}
    </div>
  )
}