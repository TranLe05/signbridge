import { useEffect, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import {
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import {
  CatalogNotFoundError,
  getSignDetail,
} from '../catalog.service'
import type { CatalogSignDetail } from '../catalog.type'
import {
  CatalogMotionPlayer,
} from '../../motion/CatalogMotionPlayer'

import '../dictionary.css'
import '../sign-detail.css'

export function SignDetailPage() {
  const { slug = '' } = useParams()

  return <SignDetailContent key={slug} signId={slug} />
}

function SignDetailContent({ signId }: { signId: string }) {
  const navigate = useNavigate()
  const location = useLocation()

  const [detail, setDetail] = useState<CatalogSignDetail | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [notFound, setNotFound] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const routeState: unknown = location.state
  let returnTo = '/dictionary'

  if (
    typeof routeState === 'object' &&
    routeState !== null &&
    'from' in routeState &&
    typeof routeState.from === 'string' &&
    /^\/dictionary(?:\?|$)/.test(routeState.from)
  ) {
    returnTo = routeState.from
  }

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    setIsLoading(true)
    setDetail(null)
    setError('')
    setNotFound(false)

    async function loadDetail() {
      try {
        const data = await getSignDetail(
          signId,
          controller.signal,
        )

        if (active) {
          setDetail(data)
        }
      } catch (requestError) {
        if (!active) return

        if (requestError instanceof CatalogNotFoundError) {
          setNotFound(true)
        } else {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Không tải được chi tiết ký hiệu.',
          )
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void loadDetail()

    return () => {
      active = false
      controller.abort()
    }
  }, [signId, attempt])

  const regionLabel = detail
    ? detail.region === 'north'
      ? 'Miền Bắc'
      : detail.region === 'south'
        ? 'Miền Nam'
        : detail.region || ''
    : ''

  return (
    <AppScreen activeNavigation="dictionary">
      <div className="sign-detail-page">
        <header className="sign-detail-header">
          <button
            className="sign-detail-back"
            type="button"
            aria-label="Quay lại từ điển"
            onClick={() =>
              navigate(returnTo, { replace: true })
            }
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Chi tiết ký hiệu</h1>
        </header>

        {isLoading ? (
          <p className="catalog-status" role="status">
            Đang tải chi tiết ký hiệu…
          </p>
        ) : notFound ? (
          <section className="dictionary-empty">
            <strong>Không tìm thấy ký hiệu</strong>

            <p>
              Ký hiệu không tồn tại hoặc đường dẫn không hợp lệ.
            </p>

            <button
              className="catalog-button"
              type="button"
              onClick={() =>
                navigate(returnTo, { replace: true })
              }
            >
              Quay lại từ điển
            </button>
          </section>
        ) : error ? (
          <section className="dictionary-empty">
            <p role="alert">{error}</p>

            <button
              className="catalog-button"
              type="button"
              onClick={() => {
                setIsLoading(true)
                setAttempt((current) => current + 1)
              }}
            >
              Thử lại
            </button>
          </section>
        ) : detail ? (
          <>
            <section className="sign-information">
              <h2>{detail.word}</h2>

              <div
                className="sign-tags"
                aria-label="Phân loại ký hiệu"
              >
                <span>{detail.category.name}</span>

                {regionLabel && <span>{regionLabel}</span>}
              </div>

              <div className="sign-instruction">
                <h3>Mô tả</h3>

                <p>
                  {detail.description?.trim() ||
                    'Chưa có mô tả cho ký hiệu này.'}
                </p>
              </div>
            </section>

            <CatalogMotionPlayer
              key={detail.id}
              motions={detail.motions}
            />

            <div className="sign-detail-actions">
              <button
                className="sign-recognition-button"
                type="button"
                onClick={() => navigate('/camera')}
              >
                Mở camera nhận diện
              </button>
            </div>
          </>
        ) : null}
      </div>
    </AppScreen>
  )
}