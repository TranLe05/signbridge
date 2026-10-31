import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { CatalogMotionPlayer } from '../../motion/CatalogMotionPlayer'
import type { CatalogVideo } from '../../dictionary/catalog-video.service'
import type { LearningQuestion } from '../learning.type'

interface Props {
  question: LearningQuestion
  onReadyChange: (ready: boolean) => void
}

export function LearningMedia({ question, onReadyChange }: Props) {
  const [mode, setMode] = useState<'motion' | 'video'>(
    question.motions.length ? 'motion' : 'video',
  )
  const video = question.video
  const useVideo = useCallback(() => {
    if (!video) return
    onReadyChange(false)
    setMode('video')
  }, [video, onReadyChange])

  if (mode === 'motion') {
    return (
      <div className="learning-media">
        <CatalogMotionPlayer
          motions={question.motions}
          onReadyChange={onReadyChange}
          onUnavailable={useVideo}
        />
        {video && (
          <button className="catalog-button" type="button" onClick={useVideo}>
            Xem video người thật
          </button>
        )}
      </div>
    )
  }

  if (!video) {
    return (
      <section className="learning-feedback">
        <p role="alert">Thẻ này chưa có nội dung hướng dẫn để phát.</p>
        <Link to="/flashcards">Quay lại Flashcard</Link>
      </section>
    )
  }

  return <LearningVideo key={video.videoUrl} video={video} onReadyChange={onReadyChange} />
}

function LearningVideo({ video, onReadyChange }: {
  video: CatalogVideo
  onReadyChange: (ready: boolean) => void
}) {
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearLoadTimeout = useCallback(() => {
    if (timeoutRef.current !== null) clearTimeout(timeoutRef.current)
    timeoutRef.current = null
  }, [])

  const fail = useCallback(() => {
    clearLoadTimeout()
    onReadyChange(false)
    setPhase('error')
  }, [clearLoadTimeout, onReadyChange])

  useEffect(() => {
    if (phase === 'loading') timeoutRef.current = setTimeout(fail, 20_000)
    return clearLoadTimeout
  }, [phase, attempt, fail, clearLoadTimeout])

  function ready() {
    clearLoadTimeout()
    setPhase('ready')
    onReadyChange(true)
  }

  return (
    <section className="learning-media" aria-label="Video luyện tập">
      <h3>Video ký hiệu</h3>
      <p>{video.region === 'south' ? 'Miền Nam' : 'Không phân vùng'}</p>
      {/* Generic accessible name: do not reveal the answer before grading. */}
      <video
        key={attempt}
        src={video.videoUrl}
        controls
        playsInline
        muted
        preload="auto"
        aria-label="Video câu hỏi ký hiệu"
        hidden={phase === 'error'}
        onLoadedData={event => {
          if (event.currentTarget.readyState >= 2) ready()
        }}
        onCanPlay={ready}
        onPlaying={ready}
        onWaiting={() => {
          if (phase === 'error') return
          onReadyChange(false)
          setPhase('loading')
        }}
        onError={fail}
      />
      {phase === 'loading' && <p role="status">Đang tải video ký hiệu…</p>}
      {phase === 'error' && (
        <div>
          <p role="alert">Không tải được video. Hãy kiểm tra kết nối rồi thử lại.</p>
          <button className="catalog-button" type="button" onClick={() => {
            onReadyChange(false)
            setPhase('loading')
            setAttempt(value => value + 1)
          }}>Thử tải video lại</button>
          <p><Link to="/flashcards">Quay lại Flashcard</Link></p>
        </div>
      )}
    </section>
  )
}
