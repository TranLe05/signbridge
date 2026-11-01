
import { useEffect, useState } from 'react'
import {
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom'

import {
  AuthExpiredError,
  ensureAuthSession,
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

  // Kiểm tra và khôi phục phiên đăng nhập.
  useEffect(() => {
    let active = true

    async function restoreSession() {
      try {
        const session = await ensureAuthSession()

        if (!active) return

        setState({
          status: 'authenticated',
          expiresAt: session.expiresAt,
        })
      } catch (error) {
        if (!active) return

        if (error instanceof AuthExpiredError) {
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
      setState({ status: 'loading' })
      setAttempt((current) => current + 1)
    }, delay)

    return () => {
      window.clearTimeout(timer)
    }
  }, [state])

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

      setState({ status: 'loading' })
      setAttempt((current) => current + 1)
    }

    window.addEventListener('storage', handleStorage)

    return () => {
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  // Kiểm tra lại khi người dùng quay về tab này.
  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        setState({ status: 'loading' })
        setAttempt((current) => current + 1)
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
  }, [])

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

  if (state.status === 'loading') {
    return (
      <AuthLayout>
        <p role="status" aria-live="polite">
          Đang kiểm tra phiên đăng nhập…
        </p>
      </AuthLayout>
    )
  }

  if (state.status === 'error') {
    return (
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
              setAttempt((current) => current + 1)
            }}
          >
            Thử lại
          </button>
        </div>
      </AuthLayout>
    )
  }

  return <Outlet />
}
