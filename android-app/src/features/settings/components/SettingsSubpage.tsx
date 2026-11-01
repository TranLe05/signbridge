import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import '../settings.css'
import '../settings-navigation.css'

export function SettingsSubpage({ title, children }: { title: string; children: ReactNode }) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => { headingRef.current?.focus() }, [])

  return (
    <AppScreen activeNavigation="profile">
      <div className="settings-page settings-detail">
        <header className="settings-detail__header">
          <Link to="/settings" className="settings-detail__back" aria-label="Về Tài khoản">
            <ChevronLeft size={22} aria-hidden="true" />
          </Link>
          <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
        </header>
        {children}
      </div>
    </AppScreen>
  )
}
