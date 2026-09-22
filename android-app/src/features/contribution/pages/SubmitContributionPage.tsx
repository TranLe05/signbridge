import {
  Check,
  ChevronLeft,
  Play,
} from 'lucide-react'
import {
  useLocation,
  useNavigate,
} from 'react-router-dom'
import {
  useState,
  type FormEvent,
} from 'react'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../contribution.css'

type ContentType =
  | 'word'
  | 'phrase'

type Region =
  | 'north'
  | 'central'
  | 'south'
  | 'unknown'

interface ContributionLocationState {
  recorded?: boolean
  duration?: number
}

export function SubmitContributionPage() {
  const navigate = useNavigate()
  const location = useLocation()

  const locationState =
    location.state as ContributionLocationState | null

  const [meaning, setMeaning] =
    useState('')

  const [
    contentType,
    setContentType,
  ] = useState<ContentType>('word')

  const [region, setRegion] =
    useState<Region>('unknown')

  const [consent, setConsent] =
    useState(false)

  const [submitted, setSubmitted] =
    useState(false)

  function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (!meaning.trim() || !consent) {
      return
    }

    setSubmitted(true)
  }

  if (submitted) {
    return (
      <AppScreen
        activeNavigation="profile"
        showNavigation={false}
      >
        <div className="contribution-success-page">
          <div
            className="contribution-success-icon"
            aria-hidden="true"
          >
            <Check
              size={30}
              strokeWidth={2.5}
            />
          </div>

          <h1>Đã gửi video</h1>

          <p>
            Video của bạn đang chờ cộng đồng xác minh
            trước khi được ghi nhận vào bộ dữ liệu.
          </p>

          <section className="contribution-success-card">
            <span>Nếu video đạt yêu cầu</span>

            <strong>+1 điểm đóng góp</strong>

            <small>
              Điểm chỉ được cộng sau khi video hoàn tất
              kiểm định.
            </small>
          </section>

          <div className="contribution-success-actions">
            <button
              className="contribution-primary-button"
              type="button"
              onClick={() =>
                navigate('/contribute/record')
              }
            >
              Đóng góp thêm
            </button>

            <button
              className="contribution-secondary-button"
              type="button"
              onClick={() =>
                navigate('/contribute')
              }
            >
              Về trung tâm đóng góp
            </button>
          </div>
        </div>
      </AppScreen>
    )
  }

  return (
    <AppScreen
      activeNavigation="profile"
      showNavigation={false}
    >
      <div className="contribution-submit-page">
        <header className="contribution-header">
          <button
            className="contribution-back"
            type="button"
            aria-label="Quay lại màn quay video"
            onClick={() =>
              navigate('/contribute/record')
            }
          >
            <ChevronLeft
              size={22}
              strokeWidth={2.4}
            />
          </button>

          <h1>Hoàn tất đóng góp</h1>
        </header>

        <section className="contribution-video-preview">
          <span>VIDEO CỦA BẠN</span>

          <div className="contribution-video-play">
            <Play
              size={25}
              fill="currentColor"
            />
          </div>

          <small>
            {locationState?.duration
              ? `${locationState.duration} giây`
              : 'Video đã quay'}
          </small>
        </section>

        <form
          className="contribution-submit-form"
          onSubmit={handleSubmit}
        >
          <label htmlFor="contribution-meaning">
            Video này thể hiện từ hoặc cụm từ nào?
          </label>

          <input
            id="contribution-meaning"
            type="text"
            value={meaning}
            placeholder="Ví dụ: Xin chào"
            onChange={(event) =>
              setMeaning(event.target.value)
            }
          />

          <fieldset>
            <legend>Loại nội dung</legend>

            <div className="contribution-choice-grid">
              <label
                className={
                  contentType === 'word'
                    ? 'is-selected'
                    : ''
                }
              >
                <input
                  type="radio"
                  name="content-type"
                  checked={contentType === 'word'}
                  onChange={() =>
                    setContentType('word')
                  }
                />

                <span>Từ</span>
              </label>

              <label
                className={
                  contentType === 'phrase'
                    ? 'is-selected'
                    : ''
                }
              >
                <input
                  type="radio"
                  name="content-type"
                  checked={contentType === 'phrase'}
                  onChange={() =>
                    setContentType('phrase')
                  }
                />

                <span>Cụm từ</span>
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend>Biến thể vùng miền</legend>

            <div className="contribution-region-grid">
              <label
                className={
                  region === 'north'
                    ? 'is-selected'
                    : ''
                }
              >
                <input
                  type="radio"
                  name="region"
                  checked={region === 'north'}
                  onChange={() =>
                    setRegion('north')
                  }
                />

                <span>Miền Bắc</span>
              </label>

              <label
                className={
                  region === 'central'
                    ? 'is-selected'
                    : ''
                }
              >
                <input
                  type="radio"
                  name="region"
                  checked={region === 'central'}
                  onChange={() =>
                    setRegion('central')
                  }
                />

                <span>Miền Trung</span>
              </label>

              <label
                className={
                  region === 'south'
                    ? 'is-selected'
                    : ''
                }
              >
                <input
                  type="radio"
                  name="region"
                  checked={region === 'south'}
                  onChange={() =>
                    setRegion('south')
                  }
                />

                <span>Miền Nam</span>
              </label>

              <label
                className={
                  region === 'unknown'
                    ? 'is-selected'
                    : ''
                }
              >
                <input
                  type="radio"
                  name="region"
                  checked={region === 'unknown'}
                  onChange={() =>
                    setRegion('unknown')
                  }
                />

                <span>Không xác định</span>
              </label>
            </div>
          </fieldset>

          <label className="contribution-consent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) =>
                setConsent(event.target.checked)
              }
            />

            <span>
              Tôi đồng ý cho SignBridge sử dụng video
              này để xây dựng, kiểm thử và cải thiện bộ
              dữ liệu phục vụ hệ thống.
            </span>
          </label>

          <button
            className="contribution-submit-button"
            type="submit"
            disabled={
              !meaning.trim() ||
              !consent
            }
          >
            Gửi đóng góp
          </button>
        </form>
      </div>
    </AppScreen>
  )
}