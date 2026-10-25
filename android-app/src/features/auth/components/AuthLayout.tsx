import type { ReactNode } from 'react'

import { OfflineNotice } from '../../../components/feedback/AsyncState'

import '../auth.css'

interface AuthLayoutProps {
  children: ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <main className="auth-page">
      <section className="auth-screen">
        <div className="auth-content">
          <OfflineNotice />
          {children}
        </div>
      </section>
    </main>
  )
}