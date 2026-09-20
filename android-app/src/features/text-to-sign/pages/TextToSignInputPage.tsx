import { useState, type FormEvent } from 'react'
import { AlertTriangle, ChevronLeft } from 'lucide-react'
import {
  useLocation,
  useNavigate,
} from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../text-to-sign.css'

const suggestions = [
  'Xin chào',
  'Cảm ơn',
  'Tôi cần giúp đỡ',
]

interface TextToSignLocationState {
  text?: string
}

export function TextToSignInputPage() {
  const navigate = useNavigate()
  const location = useLocation()

  const locationState =
    location.state as TextToSignLocationState | null

  const [text, setText] = useState(
    locationState?.text ??
      'Xin chào, rất vui được gặp bạn.',
  )

  const [showPreview, setShowPreview] = useState(true)

  function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    const normalizedText = text.trim()

    if (!normalizedText) {
      return
    }

    navigate('/avatar-player', {
      state: {
        text: normalizedText,
      },
    })
  }

  function handleSuggestion(suggestion: string) {
    setText(suggestion)
    setShowPreview(false)
  }

  function handleTextChange(
    event: React.ChangeEvent<HTMLTextAreaElement>,
  ) {
    setText(event.target.value)
    setShowPreview(false)
  }

  return (
    <AppScreen activeNavigation="home">
      <div className="text-to-sign-page">
        <header className="text-to-sign-header">
          <button
            className="text-to-sign-back"
            type="button"
            aria-label="Quay lại trang chủ"
            onClick={() => navigate('/home')}
          >
            <ChevronLeft
              size={22}
              strokeWidth={2.4}
            />
          </button>

          <h1>Văn bản → Ký hiệu</h1>
        </header>

        <form
          className="text-to-sign-form"
          onSubmit={handleSubmit}
        >
          <label htmlFor="sign-text">
            Nhập nội dung tiếng Việt
          </label>

          <div className="text-area-shell">
            <textarea
              id="sign-text"
              value={text}
              maxLength={200}
              placeholder="Nhập câu tiếng Việt"
              onChange={handleTextChange}
            />

            <span className="character-count">
              {text.length} / 200 ký tự
            </span>
          </div>

          <section
            className="quick-suggestions"
            aria-labelledby="suggestion-title"
          >
            <h2 id="suggestion-title">
              Gợi ý nhanh
            </h2>

            <div className="suggestion-list">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() =>
                    handleSuggestion(suggestion)
                  }
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </section>

          <button
            className="convert-button"
            type="submit"
            disabled={!text.trim()}
          >
            Chuyển thành ký hiệu
          </button>
        </form>

        {showPreview && (
          <section
            className="sign-preview-card"
            aria-label="Xem trước chuỗi ký hiệu"
          >
            <div className="sign-preview-card__title">
              <AlertTriangle
                size={16}
                strokeWidth={2.2}
              />

              <h2>Xem trước chuỗi ký hiệu</h2>
            </div>

            <p>
              Đã tìm thấy 5/6 ký hiệu. Từ{' '}
              <strong>“rất”</strong> chưa được hỗ trợ.
            </p>
          </section>
        )}
      </div>
    </AppScreen>
  )
}