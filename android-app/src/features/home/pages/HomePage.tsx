import { ArrowRight, Camera, Languages } from 'lucide-react'
import { Link } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import { getStoredSession } from '../../auth/auth.service'

import '../home.css'

export function HomePage() {
  const session = getStoredSession()
  const displayName = session?.user.displayName?.trim()

  return (
    <AppScreen activeNavigation="home">
      <div className="home-task-page">
        <header className="home-header">
          <p>{displayName ? `Xin chào, ${displayName} 👋` : 'Xin chào 👋'}</p>
          <h1>Bạn muốn giao tiếp thế nào?</h1>
          <p className="home-intro">Chọn cách chuyển đổi phù hợp để bắt đầu.</p>
        </header>

        <section className="home-actions" aria-label="Hai cách dịch ký hiệu">
          <Link className="home-card home-card--primary home-task-card" to="/text-to-sign">
            <span className="home-task-icon"><Languages size={24} aria-hidden="true" /></span>
            <div>
              <h2>Văn bản → Ký hiệu</h2>
              <p>Nhập câu tiếng Việt và xem ký hiệu bằng avatar hoặc video khi có dữ liệu.</p>
            </div>
            <span className="home-task-next">Bắt đầu <ArrowRight size={18} aria-hidden="true" /></span>
          </Link>

          <Link className="home-card home-task-card" to="/camera">
            <span className="home-task-icon"><Camera size={24} aria-hidden="true" /></span>
            <div>
              <h2>Ký hiệu → Văn bản</h2>
              <p>Mở camera để nhận diện các ký hiệu mà ứng dụng hiện hỗ trợ.</p>
            </div>
            <span className="home-task-next">Mở camera <ArrowRight size={18} aria-hidden="true" /></span>
          </Link>
        </section>
        <p className="home-task-hint">Từ điển và bài học luôn có trong thanh điều hướng bên dưới.</p>
      </div>
    </AppScreen>
  )
}
