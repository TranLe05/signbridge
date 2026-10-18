import { useEffect, useState } from 'react'
import { Navigate, Outlet } from 'react-router-dom'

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

export function ProtectedRoute() {
  const [state, setState] = useState<AuthState>({
    status: 'loading',
  })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true

    setState({ status: 'loading' })

    async function restoreSession() {
      try {
        const session = await ensureAuthSession()

        if (active) {
          setState({
            status: 'authenticated',
            expiresAt: session.expiresAt,
          })
        }
      } catch (error) {
        if (!active) return

        if (error instanceof AuthExpiredError) {
          setState({ status: 'unauthenticated' })
        } else {
          setState({
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Không thể kiểm tra phiên đăng nhập.',
          })
        }
      }
    }

    void restoreSession()

    return () => {
      active = false
    }
  }, [attempt])

  useEffect(() => {
    if (state.status !== 'authenticated') return

    const delay = Math.min(
      Math.max(state.expiresAt - Date.now() - 30_000, 1_000),
      2_147_483_647,
    )

    const timer = window.setTimeout(() => {
      setAttempt((current) => current + 1)
    }, delay)

    return () => window.clearTimeout(timer)
  }, [state])

  if (state.status === 'unauthenticated') {
    return <Navigate to="/login" replace />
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