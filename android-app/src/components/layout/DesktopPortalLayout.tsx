import type {ReactNode} from 'react'
import {Link, NavLink} from 'react-router-dom'
import {Building2, type LucideIcon} from 'lucide-react'
import signBridgeLogo from '../../assets/branding/img.png'
import '../../features/company/company.css'

export interface PortalNavItem {
    to: string
    label: string
    icon: LucideIcon
    end?: boolean
}

interface DesktopPortalLayoutProps {
    organizationName: string
    portalTitle: string
    currentSection: string
    navItems: PortalNavItem[]
    headerRight?: ReactNode
    children: ReactNode
}

export function DesktopPortalLayout({
                                        organizationName,
                                        portalTitle,
                                        currentSection,
                                        navItems,
                                        headerRight,
                                        children,
                                    }: DesktopPortalLayoutProps) {
    return (
        <div className="company-web b2b-scope">
            <aside>
                <Link className="company-brand" to={navItems[0]?.to ?? '/teacher/classes'}>
                    <img src={signBridgeLogo} alt="" aria-hidden="true"/>
                    <span className="company-brand__name">
                        <span className="company-brand__sign">Sign</span>
                        <span className="company-brand__bridge">Bridge</span>
                    </span>
                </Link>

                <div className="company-org">
                    <Building2 size={19} aria-hidden="true"/>
                    <strong>{organizationName}</strong>
                </div>

                <nav aria-label={portalTitle}>
                    {navItems.map((item) => {
                        const Icon = item.icon
                        return (
                            <NavLink key={item.to} to={item.to} end={item.end}>
                                <Icon size={18} aria-hidden="true"/> {item.label}
                            </NavLink>
                        )
                    })}
                </nav>
            </aside>

            <main>
                <header>
                    <div className="company-breadcrumb">
                        {portalTitle} <span>/</span> {currentSection}
                    </div>
                    {headerRight}
                </header>
                <div className="company-content">{children}</div>
            </main>
        </div>
    )
}