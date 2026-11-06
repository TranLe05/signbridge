import { useEffect, useState } from 'react'

import { CatalogMotionPlayer } from '../../motion/CatalogMotionPlayer'
import { getCatalogVideo } from '../catalog-video.service'
import type { CatalogSignDetail } from '../catalog.type'

import './sign-media.css'

interface SignMediaProps {
  sign: CatalogSignDetail
}

export function SignMedia({ sign }: SignMediaProps) {
  return (
    <SignMediaContent
      key={JSON.stringify([sign.id, sign.key, sign.region])}
      sign={sign}
    />
  )
}

function SignMediaContent({ sign }: SignMediaProps) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [mappingError, setMappingError] = useState('')
  const [videoError, setVideoError] = useState(false)
  const [mappingAttempt, setMappingAttempt] = useState(0)
  const [videoAttempt, setVideoAttempt] = useState(0)
  const [selected, setSelected] = useState<
    'video' | 'avatar'
  >('video')

  const motions = sign.motions.filter(
    (motion) =>
      motion.region === sign.region ||
      motion.region === '',
  )

  const hasAvatar = motions.length > 0

  const regionLabel =
    sign.region === 'south'
      ? 'Miền Nam'
      : sign.region === 'north'
        ? 'Miền Bắc'
        : 'Chung'

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function load() {
      try {
        const video = await getCatalogVideo(
          sign.id,
          sign.key,
          sign.region,
          controller.signal,
        )

        if (active) {
          setVideoUrl(video?.videoUrl ?? null)
        }
      } catch (error) {
        if (!active) return

        setMappingError(
          error instanceof Error
            ? error.message
            : 'Không tải được video ký hiệu.',
        )
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      active = false
      controller.abort()
    }
  }, [
    sign.id,
    sign.key,
    sign.region,
    mappingAttempt,
  ])

  const showAvatar =
    hasAvatar && (selected === 'avatar' || !videoUrl)

  return (
    <section
      className="sign-media"
      aria-label="Hướng dẫn ký hiệu"
    >
      <h3>Hướng dẫn ký hiệu</h3>

      <p className="sign-media-region">
        {regionLabel}
      </p>

      {loading ? (
        <p role="status">Đang tải nội dung hướng dẫn…</p>
      ) : (
        <>
          {mappingError && (
            <div className="sign-media-message">
              <p role="alert">{mappingError}</p>

              <button
                className="catalog-button"
                type="button"
                onClick={() => {
                  setLoading(true)
                  setVideoUrl(null)
                  setMappingError('')
                  setVideoError(false)
                  setMappingAttempt((current) => current + 1)
                }}
              >
                Tải lại danh sách video
              </button>
            </div>
          )}

          {videoUrl && hasAvatar && (
            <div
              className="sign-media-options"
              role="group"
              aria-label="Chọn cách xem ký hiệu"
            >
              <button
                className="catalog-button"
                type="button"
                aria-pressed={selected === 'video'}
                onClick={() => setSelected('video')}
              >
                Video
              </button>

              <button
                className="catalog-button"
                type="button"
                aria-pressed={selected === 'avatar'}
                onClick={() => setSelected('avatar')}
              >
                Avatar
              </button>
            </div>
          )}

          {showAvatar ? (
            <CatalogMotionPlayer motions={motions} />
          ) : videoUrl ? (
            <div className="sign-media-video">
              <video
                key={`${videoUrl}:${videoAttempt}`}
                src={videoUrl}
                controls
                playsInline
                preload="metadata"
                aria-label={`Video ký hiệu ${sign.word}, ${regionLabel}`}
                onError={() => setVideoError(true)}
                onLoadedData={() => setVideoError(false)}
              />

              {videoError && (
                <div className="sign-media-message">
                  <p role="alert">
                    Không phát được video. Vui lòng thử lại.
                  </p>

                  <button
                    className="catalog-button"
                    type="button"
                    onClick={() => {
                      setVideoError(false)
                      setVideoAttempt((current) => current + 1)
                    }}
                  >
                    Tải lại video
                  </button>
                </div>
              )}
            </div>
          ) : !mappingError ? (
            <p>
              Chưa có video hoặc avatar cho vùng ký hiệu này.
            </p>
          ) : null}
        </>
      )}
    </section>
  )
}
