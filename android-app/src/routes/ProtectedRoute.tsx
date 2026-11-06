
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom'

import {
  AuthExpiredError,
  ensureAuthSession,
  getStoredSession,
} from '../features/auth/auth.service'
import { AuthLayout } from '../features/auth/components/AuthLayout'

type AuthState =
  | { status: 'loading' }
  | { status: 'authenticated'; expiresAt: number }
  | { status: 'unauthenticated' }
  | { status: 'error'; message: string }

const AUTH_SESSION_KEY = 'signbridge.auth.session'

export function ProtectedRoute() {
  const location = useLocation()

  const [state, setState] = useState<AuthState>({
    status: 'loading',
  })
  const [attempt, setAttempt] = useState(0)
  const [contentUserId, setContentUserId] = useState<string | null>(null)
  const generationRef = useRef(0)

  // Same-user revalidation must not destroy form state or restart media.
  // Retain the text editor on a temporary validation failure. Other screens
  // still unmount when blocked, releasing camera/media resources as before.
  // Drop every screen on logout/account changes.
  const revalidate = useCallback(() => {
    generationRef.current += 1
    const stored = getStoredSession()
    if (!stored) {
      setContentUserId(null)
      setState({ status: 'unauthenticated' })
    } else if (stored.user.id !== contentUserId) {
      setContentUserId(null)
      setState({ status: 'loading' })
    } else if (stored.expiresAt <= Date.now()) {
      setState({ status: 'loading' })
    }
    setAttempt(current => current + 1)
  }, [contentUserId])

  // Kiểm tra và khôi phục phiên đăng nhập.
  useEffect(() => {
    let active = true
    const generation = generationRef.current

    async function restoreSession() {
      try {
        const session = await ensureAuthSession()

        if (!active || generation !== generationRef.current) return
        if (getStoredSession()?.user.id !== session.user.id) {
          throw new AuthExpiredError()
        }

        setContentUserId(session.user.id)
        setState({
          status: 'authenticated',
          expiresAt: session.expiresAt,
        })
      } catch (error) {
        if (!active || generation !== generationRef.current) return

        if (error instanceof AuthExpiredError) {
          setContentUserId(null)
          setState({ status: 'unauthenticated' })
          return
        }

        setState({
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Không thể kiểm tra phiên đăng nhập.',
        })
      }
    }

    void restoreSession()

    return () => {
      active = false
    }
  }, [attempt])

  // Kiểm tra lại trước khi access token hết hạn.
  useEffect(() => {
    if (state.status !== 'authenticated') return

    const delay = Math.min(
      Math.max(
        state.expiresAt - Date.now() - 30_000,
        1_000,
      ),
      2_147_483_647,
    )

    const timer = window.setTimeout(() => {
      revalidate()
    }, delay)

    return () => {
      window.clearTimeout(timer)
    }
  }, [state, revalidate])

  // Phát hiện đăng nhập / đăng xuất ở tab khác.
  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (
        event.storageArea !== localStorage ||
        (event.key !== AUTH_SESSION_KEY &&
          event.key !== null)
      ) {
        return
      }

      revalidate()
    }

    window.addEventListener('storage', handleStorage)

    return () => {
      window.removeEventListener('storage', handleStorage)
    }
  }, [revalidate])

  // Kiểm tra lại khi người dùng quay về tab này.
  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        revalidate()
      }
    }

    document.addEventListener(
      'visibilitychange',
      handleVisibilityChange,
    )

    return () => {
      document.removeEventListener(
        'visibilitychange',
        handleVisibilityChange,
      )
    }
  }, [revalidate])

  if (state.status === 'unauthenticated') {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from:
            location.pathname +
            location.search +
            location.hash,
        }}
      />
    )
  }

  return (
    <>
      {state.status === 'loading' && (
        <AuthLayout>
          <p role="status" aria-live="polite">
            Đang kiểm tra phiên đăng nhập…
          </p>
        </AuthLayout>
      )}

      {state.status === 'error' && (
        <AuthLayout>
          <div className="auth-form">
            <p className="field-error" role="alert">
              {state.message}
            </p>

            <button
              className="primary-button"
              type="button"
              onClick={() => {
                setState({ status: 'loading' })
                revalidate()
              }}
            >
              Thử lại
            </button>
          </div>
        </AuthLayout>
      )}
      {contentUserId !== null && (
        state.status === 'authenticated' || location.pathname === '/text-to-sign' || location.pathname.startsWith('/text-to-sign/')
      ) && (
        <div
          key="protected-content"
          hidden={state.status !== 'authenticated'}
          style={state.status === 'authenticated' ? { display: 'contents' } : undefined}
        >
          <Outlet key={contentUserId} context={{ active: state.status === 'authenticated' }} />
        </div>
      )}
    </>
  )
}
