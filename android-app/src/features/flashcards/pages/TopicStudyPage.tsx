import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { LearningMedia } from '../components/LearningMedia'
import { getLearningPractice } from '../learning.service'
import type { LearningPractice } from '../learning.type'
import '../flashcards.css'
import '../learning-flow.css'

export function TopicStudyPage() {
  const [params] = useSearchParams()
  const deckId = params.get('deckId') || 'all'
  return <StudyDeck key={deckId} deckId={deckId} />
}

function StudyDeck({ deckId }: { deckId: string }) {
  const [data, setData] = useState<LearningPractice | null>(null)
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const [ready, setReady] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [finished, setFinished] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void getLearningPractice(deckId, controller.signal).then(value => {
      if (!controller.signal.aborted) setData(value)
    }).catch(e => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được bài học.')
    })
    return () => controller.abort()
  }, [deckId, attempt])

  const question = data?.questions[index]
  const label = question?.options.find(option => option.id === question.signId)?.label
  const last = Boolean(data && index === data.questions.length - 1)

  return (
    <AppScreen activeNavigation="flashcards" showNavigation={false}>
      <div className="learning-study-page">
        <Link className="learning-study-back" to="/flashcards">← Học & luyện tập</Link>
        <header className="learning-study-heading">
          <h1>Học từ vựng</h1>
          <p>Mỗi lần một ký hiệu. Quan sát và ghi nhớ trước khi tiếp tục.</p>
        </header>

        {error && <section role="alert" className="learning-feedback">
          <p>{error}</p>
          <button className="catalog-button" type="button" onClick={() => {
            setError('')
            setData(null)
            setAttempt(value => value + 1)
          }}>Thử lại</button>
        </section>}
        {!data && !error && <p role="status">Đang tải bài học…</p>}
        {data && data.questions.length === 0 && <p role="status">Chủ đề chưa có nội dung có thể phát.</p>}

        {data && finished && (
          <section className="learning-study-complete">
            <h2>Đã xem hết {data.questions.length} ký hiệu</h2>
            <p>Bạn có thể luyện tập để kiểm tra mức độ ghi nhớ.</p>
            <Link className="learning-path-primary" to={`/flashcards/practice?deckId=${encodeURIComponent(deckId)}`}>Bắt đầu luyện tập</Link>
            <Link className="learning-path-subtle" to="/flashcards">Chọn chủ đề khác</Link>
          </section>
        )}

        {question && !finished && (
          <>
            <p className="learning-study-count">Ký hiệu {index + 1} / {data!.questions.length}</p>
            <div className="flashcard-session-progress" role="progressbar"
              aria-label="Tiến độ bài học" aria-valuemin={0}
              aria-valuemax={data!.questions.length} aria-valuenow={index + 1}>
              <span style={{ width: `${((index + 1) / data!.questions.length) * 100}%` }} />
            </div>
            <h2 className="learning-study-term">{label ?? 'Ký hiệu'}</h2>
            <LearningMedia key={question.id} question={question} onReadyChange={setReady} />
            <div className="learning-study-actions">
              <button type="button" disabled={index === 0} onClick={() => {
                setReady(false)
                setIndex(value => value - 1)
              }}>Trước</button>
              <button type="button" disabled={!ready} onClick={() => {
                setReady(false)
                if (last) setFinished(true)
                else setIndex(value => value + 1)
              }}>{last ? 'Hoàn thành' : 'Tiếp theo'}</button>
            </div>
          </>
        )}
      </div>
    </AppScreen>
  )
}
