import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { fetchSentenceLessons, fetchSentenceTopics, type SentenceLesson, type SentenceTopic } from '../learning.api'
import { SignSequencePreview } from '../../text-to-sign/SignSequencePreview'
import { resolveTextToSign, type TextToSignResult } from '../../text-to-sign/text-to-sign.service'
import '../../text-to-sign/composition.css'
import '../learning-flow.css'

export function SentenceStudyPage() {
  const [topics, setTopics] = useState<SentenceTopic[]>([])
  const [selected, setSelected] = useState('0')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void fetchSentenceTopics(controller.signal).then(rows => {
      if (!controller.signal.aborted) {
        setTopics(rows)
        setSelected('0')
      }
    }).catch(e => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được chủ đề.')
    })
    return () => controller.abort()
  }, [attempt])

  const topic = topics[Number(selected)]

  return (
    <AppScreen activeNavigation="flashcards" showNavigation={false}>
      <div className="learning-study-page composition-page">
        <Link className="learning-study-back" to="/flashcards">← Học & luyện tập</Link>
        <header className="learning-study-heading">
          <h1>Học câu mẫu</h1>
          <p>Mỗi lần một câu. Xem cách diễn đạt bằng ký hiệu rồi chuyển câu tiếp theo.</p>
        </header>
        {error && <section role="alert" className="learning-feedback">
          <p>{error}</p>
          <button className="catalog-button" type="button" onClick={() => {
            setError('')
            setAttempt(value => value + 1)
          }}>Thử lại</button>
        </section>}
        {!topics.length && !error && <p role="status">Đang tải chủ đề…</p>}
        {!!topics.length && (
          <label className="learning-sentence-picker">Chủ đề
            <select value={selected} onChange={event => setSelected(event.target.value)}>
              {topics.map((item, i) => (
                <option key={`${item.domain}:${item.topic}`} value={String(i)}>
                  {item.domain} · {item.topic} ({item.total})
                </option>
              ))}
            </select>
          </label>
        )}
        {topic && <Lessons key={`${topic.domain}:${topic.topic}`} topic={topic} />}
      </div>
    </AppScreen>
  )
}

function Lessons({ topic }: { topic: SentenceTopic }) {
  const [page, setPage] = useState(1)
  const [index, setIndex] = useState(0)
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchSentenceLessons>> | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const navigateBack = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    void fetchSentenceLessons(topic, page, controller.signal).then(rows => {
      if (!controller.signal.aborted) {
        setData(rows)
        setIndex(navigateBack.current ? Math.max(0, rows.items.length - 1) : 0)
        navigateBack.current = false
      }
    }).catch(e => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được câu mẫu.')
    })
    return () => controller.abort()
  }, [topic, page, attempt])

  const lesson = data?.items[index]
  const total = data?.total ?? 0
  const pageSize = data?.pageSize ?? 1
  const globalIndex = (page - 1) * pageSize + index
  const hasNext = Boolean(data && globalIndex + 1 < total)

  function next() {
    if (!data) return
    if (index + 1 < data.items.length) setIndex(value => value + 1)
    else if (hasNext) {
      setData(null)
      setError('')
      setPage(value => value + 1)
    }
  }

  function previous() {
    if (!data) return
    if (index > 0) setIndex(value => value - 1)
    else if (page > 1) {
      navigateBack.current = true
      setData(null)
      setError('')
      setPage(value => value - 1)
    }
  }

  return (
    <section className="learning-sentence-list">
      {error && <p role="alert">{error} <button className="catalog-button" type="button" onClick={() => {
        setError('')
        setAttempt(value => value + 1)
      }}>Thử lại</button></p>}
      {!data && !error && <p role="status">Đang tải câu mẫu…</p>}
      {data && !lesson && <p role="status">Chủ đề chưa có câu mẫu.</p>}
      {lesson && <>
        <p className="learning-study-count">Câu {globalIndex + 1} / {total}</p>
        <SentenceCard key={`${page}:${index}:${lesson.text}`} lesson={lesson} />
        <nav className="learning-sentence-pagination" aria-label="Chuyển câu mẫu">
          <button type="button" disabled={globalIndex === 0} onClick={previous}>Câu trước</button>
          <button type="button" disabled={!hasNext} onClick={next}>Câu tiếp theo</button>
        </nav>
      </>}
    </section>
  )
}

function SentenceCard({ lesson }: { lesson: SentenceLesson }) {
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState<TextToSignResult | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || !lesson.gloss) return
    const controller = new AbortController()
    void resolveTextToSign(lesson.gloss, controller.signal).then(value => {
      if (!controller.signal.aborted) setResult(value)
    }).catch(e => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được ký hiệu.')
    })
    return () => controller.abort()
  }, [open, lesson.gloss])

  return <article className="learning-sentence-card">
    <small>{lesson.kind}</small>
    <h2>{lesson.text}</h2>
    <p>Cú pháp ký hiệu: {lesson.gloss || 'Chưa có quy tắc phù hợp'}</p>
    {lesson.gloss && <button type="button" onClick={() => {
      setError('')
      setResult(null)
      setOpen(value => !value)
    }}>{open ? 'Ẩn minh họa' : 'Xem ký hiệu'}</button>}
    {open && (error
      ? <p role="alert">{error}</p>
      : result
        ? <SignSequencePreview result={result} />
        : <p role="status">Đang tải ký hiệu…</p>)}
  </article>
}
