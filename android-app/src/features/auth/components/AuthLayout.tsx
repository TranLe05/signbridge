import type { ReactNode } from 'react'
import '../auth.css'

interface AuthLayoutProps {
  children: ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <main className="auth-page">
      <section className="auth-screen">
        <div className="auth-content">
          {children}
        </div>
      </section>
    </main>
  )
}