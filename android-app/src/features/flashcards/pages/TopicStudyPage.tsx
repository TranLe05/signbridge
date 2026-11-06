import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { LearningMedia } from '../components/LearningMedia'
import { getLearningPractice } from '../learning.service'
import type { LearningPractice } from '../learning.type'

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
  useEffect(() => {
    const controller = new AbortController()
    void getLearningPractice(deckId, controller.signal).then(value => {
      if (!controller.signal.aborted) setData(value)
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được bài học.') })
    return () => controller.abort()
  }, [deckId, attempt])
  const question = data?.questions[index]
  const label = question?.options.find(option => option.id === question.signId)?.label
  return <AppScreen activeNavigation="flashcards"><div className="flashcard-home-page">
    <Link to="/flashcards">← Học &amp; luyện tập</Link>
    <h1>Học từ vựng</h1>
    <p>Xem video hoặc avatar, ghi nhớ nghĩa rồi chuyển sang luyện tập.</p>
    {error && <div role="alert">{error}<button className="catalog-button" onClick={() => { setError(''); setAttempt(x => x + 1) }}>Tải lại</button></div>}
    {!data && !error && <p role="status">Đang tải bài học…</p>}
    {data && !question && <p role="status">Chủ đề chưa có nội dung có thể phát.</p>}
    {question && <>
      <p>Từ {index + 1}/{data!.questions.length}</p><h2>{label}</h2>
      <LearningMedia key={question.id} question={question} onReadyChange={setReady} />
      <div className="composition-actions">
        <button className="catalog-button" disabled={index === 0} onClick={() => { setReady(false); setIndex(x => x - 1) }}>Từ trước</button>
        <button className="catalog-button" disabled={!ready || index + 1 >= data!.questions.length} onClick={() => { setReady(false); setIndex(x => x + 1) }}>Từ tiếp theo</button>
      </div>
      <Link className="flashcard-primary-action" to={`/flashcards/practice?deckId=${encodeURIComponent(deckId)}`}>Luyện tập chủ đề này</Link>
    </>}
  </div></AppScreen>
}
