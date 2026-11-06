import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { fetchSentenceLessons, fetchSentenceTopics, type SentenceLesson, type SentenceTopic } from '../learning.api'
import { SignSequencePreview } from '../../text-to-sign/SignSequencePreview'
import { resolveTextToSign, type TextToSignResult } from '../../text-to-sign/text-to-sign.service'
import '../../text-to-sign/composition.css'

export function SentenceStudyPage() {
  const [topics, setTopics] = useState<SentenceTopic[]>([])
  const [selected, setSelected] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void fetchSentenceTopics(controller.signal).then(rows => {
      if (!controller.signal.aborted) { setTopics(rows); setSelected('0') }
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được chủ đề.') })
    return () => controller.abort()
  }, [attempt])
  const topic = topics[Number(selected)]
  return <AppScreen activeNavigation="flashcards"><div className="flashcard-home-page composition-page">
    <Link to="/flashcards">← Học &amp; luyện tập</Link><h1>Học câu mẫu</h1>
    <p>Chọn chủ đề để xem câu tiếng Việt, cú pháp ký hiệu và các video/motion hiện có.</p>
    {error && <p role="alert">{error} <button onClick={() => { setError(''); setAttempt(x => x + 1) }}>Tải lại</button></p>}
    {!topics.length && !error && <p role="status">Đang tải chủ đề…</p>}
    {!!topics.length && <label>Chủ đề câu mẫu<select value={selected} onChange={event => setSelected(event.target.value)}>
      {topics.map((item, i) => <option key={`${item.domain}:${item.topic}`} value={String(i)}>{item.domain} · {item.topic} ({item.total})</option>)}
    </select></label>}
    {topic && <Lessons key={`${topic.domain}:${topic.topic}`} topic={topic} />}
  </div></AppScreen>
}

function Lessons({ topic }: { topic: SentenceTopic }) {
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchSentenceLessons>> | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void fetchSentenceLessons(topic, page, controller.signal).then(rows => {
      if (!controller.signal.aborted) setData(rows)
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được câu mẫu.') })
    return () => controller.abort()
  }, [topic, page, attempt])
  return <section>
    {error && <p role="alert">{error}<button onClick={() => { setError(''); setAttempt(x => x + 1) }}>Tải lại</button></p>}
    {!data && !error && <p role="status">Đang tải câu mẫu…</p>}
    {data?.items.map(row => <SentenceCard key={`${page}:${row.text}`} lesson={row} />)}
    {data && <nav className="composition-actions" aria-label="Trang câu mẫu">
      <button disabled={page === 1} onClick={() => { setData(null); setError(''); setPage(x => x - 1) }}>Trang trước</button>
      <span>{page}/{Math.ceil(data.total / data.pageSize)}</span>
      <button disabled={page * data.pageSize >= data.total} onClick={() => { setData(null); setError(''); setPage(x => x + 1) }}>Trang sau</button>
    </nav>}
  </section>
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
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được ký hiệu.') })
    return () => controller.abort()
  }, [open, lesson.gloss])
  return <article className="plans-card">
    <small>{lesson.kind}</small><h2>{lesson.text}</h2>
    <p>Cú pháp ký hiệu: {lesson.gloss || 'Chưa có quy tắc phù hợp'}</p>
    {lesson.gloss && <button className="catalog-button" onClick={() => { setError(''); setResult(null); setOpen(x => !x) }}>{open ? 'Đóng ký hiệu' : 'Xem video / motion'}</button>}
    {open && <>{error ? <p role="alert">{error}</p> : result ? <SignSequencePreview result={result} /> : <p role="status">Đang tra ký hiệu…</p>}</>}
  </article>
}
