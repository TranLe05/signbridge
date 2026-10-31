
import { Footer } from '../../../components/layout/Footer'
import { Header } from '../../../components/layout/Header'

import { ContactSection } from '../components/ContactSection'
import { DownloadSection } from '../components/DownloadSection'
import { FanpageSection } from '../components/FanpageSection'
import { FeaturesSection } from '../components/FeaturesSection'
import { FeedbackSection } from '../components/FeedbackSection'
import { HeroSection } from '../components/HeroSection'

export function LandingPage() {
  return (
    <div className="landing-page">
      <Header />

      <main>
        <HeroSection />
        <FeaturesSection />
        <DownloadSection />
        <FeedbackSection />
        <FanpageSection />
        <ContactSection />
      </main>

      <Footer />
    </div>
  )
}
