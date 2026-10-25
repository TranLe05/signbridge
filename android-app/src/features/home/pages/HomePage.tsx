import { Link } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import { getStoredSession } from '../../auth/auth.service'

import '../home.css'

export function HomePage() {
  const session = getStoredSession()
  const displayName = session?.user.displayName?.trim()

  return (
    <AppScreen activeNavigation="home">
      <header className="home-header">
        <p>
          {displayName ? `Xin chào, ${displayName} 👋` : 'Xin chào 👋'}
        </p>

        <h1>Bạn muốn giao tiếp theo cách nào?</h1>
      </header>

      <section
        className="home-actions"
        aria-label="Các chức năng giao tiếp"
      >
        <article className="home-card home-card--primary">
          <div>
            <h2>Ký hiệu → Văn bản</h2>

            <p>
              Mở camera và thực hiện ký hiệu trong phạm vi
              ứng dụng hỗ trợ.
            </p>
          </div>

          <Link className="home-card__button" to="/camera">
            Mở Camera
          </Link>
        </article>

        <Link className="home-card" to="/text-to-sign">
          <h2>Văn bản → Ký hiệu</h2>

          <p>
            Nhập văn bản và xem biểu diễn ký hiệu
            khi có dữ liệu chuyển động phù hợp.
          </p>
        </Link>

        <Link className="home-card" to="/dictionary">
          <h2>Từ điển ký hiệu</h2>

          <p>
            Tra cứu từ vựng, chủ đề và dữ liệu ký hiệu.
          </p>
        </Link>
      </section>

      <section
        className="home-learning"
        aria-labelledby="learning-title"
      >
        <h2 id="learning-title">Học &amp; luyện tập</h2>

        <Link
          className="home-learning-card"
          to="/flashcards"
        >
          <div>
            <strong>Ôn tập Flashcard</strong>

            <p>
              Ôn lại từ vựng và luyện ghi nhớ ký hiệu.
            </p>
          </div>

          <span aria-hidden="true">›</span>
        </Link>
      </section>
    </AppScreen>
  )
}