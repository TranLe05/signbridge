import type { ReactNode } from 'react'

import { OfflineNotice } from '../feedback/AsyncState'
import {
  BottomNavigation,
  type NavigationItem,
} from './BottomNavigation'

import './layout.css'

interface AppScreenProps {
  children: ReactNode
  activeNavigation?: NavigationItem
  showNavigation?: boolean
}

export function AppScreen({
  children,
  activeNavigation = 'home',
  showNavigation = true,
}: AppScreenProps) {
  return (
    <main className="app-page">
      <section className="app-screen">
        <div className="app-content">
          <OfflineNotice />
          {children}
        </div>

        {showNavigation && (
          <BottomNavigation activeItem={activeNavigation} />
        )}
      </section>
    </main>
  )
}