import { Footer } from '../../../components/layout/Footer'
import { Header } from '../../../components/layout/Header'
import { ContactSection } from '../components/ContactSection'
import { ExperienceSection } from '../components/ExperienceSection'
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
        <ExperienceSection />
        <FeedbackSection />
        <ContactSection />
      </main>

      <Footer />
    </div>
  )
}