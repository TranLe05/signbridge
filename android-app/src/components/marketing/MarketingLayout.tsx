import { Outlet } from 'react-router-dom'

import { MarketingFooter } from './MarketingFooter'
import { MarketingHeader } from './MarketingHeader'

import './marketing-layout.css'

export function MarketingLayout() {
  return (
    <div className="marketing-site">
      <MarketingHeader />

      <Outlet />

      <MarketingFooter />
    </div>
  )
}