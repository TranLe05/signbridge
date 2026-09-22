import {
  BookOpenCheck,
  BookOpenText,
  Camera,
  Home,
  UserRound,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'

export type NavigationItem =
  | 'home'
  | 'camera'
  | 'dictionary'
  | 'flashcards'
  | 'profile'

interface BottomNavigationProps {
  activeItem: NavigationItem
}

const navigationItems = [
  {
    id: 'home' as const,
    label: 'Trang chủ',
    to: '/home',
    icon: Home,
  },
  {
    id: 'camera' as const,
    label: 'Camera',
    to: '/camera',
    icon: Camera,
  },
  {
    id: 'dictionary' as const,
    label: 'Từ điển',
    to: '/dictionary',
    icon: BookOpenText,
  },
  {
    id: 'flashcards' as const,
    label: 'Flashcard',
    to: '/flashcards',
    icon: BookOpenCheck,
  },
  {
    id: 'profile' as const,
    label: 'Tài khoản',
    to: '/settings',
    icon: UserRound,
  },
]

export function BottomNavigation({
  activeItem,
}: BottomNavigationProps) {
  return (
    <nav
      className="bottom-navigation"
      aria-label="Điều hướng chính"
    >
      {navigationItems.map((item) => {
        const Icon = item.icon

        return (
          <NavLink
            key={item.id}
            className={`bottom-navigation__item ${
              activeItem === item.id ? 'is-active' : ''
            }`}
            to={item.to}
          >
            <Icon
              size={18}
              strokeWidth={1.8}
              aria-hidden="true"
            />

            <span>{item.label}</span>
          </NavLink>
        )
      })}
    </nav>
  )
}