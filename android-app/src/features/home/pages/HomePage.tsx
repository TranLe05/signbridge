import { Link } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../home.css'

export function HomePage() {
  return (
    <AppScreen activeNavigation="home">
      <header className="home-header">
        <p>Xin chào, Anh Thư 👋</p>

        <h1>
          Bạn muốn giao tiếp theo cách nào?
        </h1>
      </header>

      <section
        className="home-actions"
        aria-label="Các chức năng giao tiếp"
      >
        <article className="home-card home-card--primary">
          <div>
            <h2>Ký hiệu → Văn bản</h2>

            <p>
              Mở camera và thực hiện ký hiệu. Kết quả
              sẽ hiển thị dưới dạng chữ.
            </p>
          </div>

          <Link
            className="home-card__button"
            to="/camera"
          >
            Mở Camera
          </Link>
        </article>

        <Link
          className="home-card"
          to="/text-to-sign"
        >
          <h2>Văn bản → Ký hiệu</h2>

          <p>
            Nhập câu tiếng Việt và xem avatar biểu diễn.
          </p>
        </Link>

        <Link
          className="home-card"
          to="/dictionary"
        >
          <h2>Từ điển ký hiệu</h2>

          <p>
            Tra cứu theo từ, chủ đề và xem chuyển động.
          </p>
        </Link>
      </section>

      <section
        className="home-learning"
        aria-labelledby="learning-title"
      >
        <h2 id="learning-title">
          Học &amp; luyện tập
        </h2>

        <Link
          className="home-learning-card"
          to="/flashcards"
        >
          <div>
            <strong>Ôn tập Flashcard</strong>

            <p>
              12 thẻ đang chờ bạn ôn tập hôm nay.
            </p>
          </div>

          <span aria-hidden="true">›</span>
        </Link>
      </section>
    </AppScreen>
  )
}