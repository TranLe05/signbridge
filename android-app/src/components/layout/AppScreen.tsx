import { useEffect, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'

import { OfflineNotice } from '../feedback/AsyncState'
import {
  BottomNavigation,
  type NavigationItem,
} from './BottomNavigation'
import {
  isLearnerWorkspaceActive,
  setLearnerWorkspaceMode,
  useIsInsideLearnerLayout,
} from '../../features/student-b2b/learner-layout'
import { LearnerBottomNav } from '../../features/student-b2b/LearnerBottomNav'

import './layout.css'

interface AppScreenProps {
  children: ReactNode
  activeNavigation?: NavigationItem
  showNavigation?: boolean
  wide?: boolean
}

export function AppScreen({
                            children,
                            activeNavigation = 'home',
                            showNavigation = true,
                            wide = false,
                          }: AppScreenProps) {
  const insideLearnerLayout = useIsInsideLearnerLayout()
  const { pathname } = useLocation()

  useEffect(() => {
    if (pathname === '/home' && isLearnerWorkspaceActive()) {
      setLearnerWorkspaceMode(false)
    }
  }, [pathname])

  if (insideLearnerLayout) {
    return (
        <>
          <OfflineNotice />
          {children}
        </>
    )
  }

  const useLearnerNav = pathname !== '/home' && isLearnerWorkspaceActive()

  return (
      <main className="app-page">
        <section className={`app-screen${wide ? ' app-screen--wide' : ''}`}>
          <div className="app-content">
            <OfflineNotice />
            {children}
          </div>

          {showNavigation && (
              useLearnerNav ? (
                  <LearnerBottomNav />
              ) : (
                  <BottomNavigation activeItem={activeNavigation} />
              )
          )}
        </section>
      </main>
  )
}