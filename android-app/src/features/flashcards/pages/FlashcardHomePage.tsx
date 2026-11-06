import { BookOpenCheck, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/feedback/AsyncState'
import { SelectControl } from '../../../components/forms/SelectControl'
import { AppScreen } from '../../../components/layout/AppScreen'
import { AuthExpiredError } from '../../auth/auth.service'
import { getLearningOverview, LearningUnavailableError } from '../learning.service'
import type { LearningOverview } from '../learning.type'

import '../flashcards.css'
import '../learning-flow.css'

type LoadState = 'loading' | 'ready' | 'unavailable' | 'error'

export function FlashcardHomePage() {
  const navigate = useNavigate()
  const [state, setState] = useState<LoadState>('loading')
  const [overview, setOverview] = useState<LearningOverview | null>(null)
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)
  const [selectedDeckId, setSelectedDeckId] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    async function loadOverview() {
      try {
        const data = await getLearningOverview(controller.signal)
        if (controller.signal.aborted) return
        setOverview(data)
        setState('ready')
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof AuthExpiredError) {
          navigate('/login', { replace: true })
          return
        }
        setState(error instanceof LearningUnavailableError ? 'unavailable' : 'error')
        setMessage(error instanceof LearningUnavailableError
          ? 'Nội dung học chưa sẵn sàng. Bạn vẫn có thể tra cứu trong từ điển.'
          : 'Không tải được nội dung học. Vui lòng thử lại.')
      }
    }
    void loadOverview()
    return () => controller.abort()
  }, [navigate, retry])

  const selectedDeck = overview?.decks.find(deck => deck.id === selectedDeckId)
    ?? overview?.decks.find(deck => deck.canPractice && deck.totalCards > 0)
    ?? overview?.decks[0]
    ?? null
  const canStart = Boolean(selectedDeck?.canPractice && selectedDeck.totalCards > 0)
  const deckQuery = encodeURIComponent(selectedDeck?.id ?? 'all')

  return (
    <AppScreen activeNavigation="flashcards">
      <div className="flashcard-home-page learning-flow">
        <header className="learning-flow-heading">
          <span className="learning-flow-eyebrow">Học & luyện tập</span>
          <h1>Hôm nay học gì?</h1>
          <p>Chọn một chủ đề và học từng bước. Khi sẵn sàng, bạn có thể luyện ghi nhớ.</p>
        </header>

        {state === 'loading' && <AsyncState kind="loading" title="Đang tải bài học…" />}
        {(state === 'unavailable' || state === 'error') && (
          <AsyncState
            kind={state}
            title="Chưa tải được bài học"
            description={message}
            action={{ label: 'Thử lại', onClick: () => {
              setState('loading')
              setOverview(null)
              setRetry(value => value + 1)
            } }}
          />
        )}

        {state === 'ready' && overview && (
          <>
            <section className="learning-path-card" aria-labelledby="learning-path-title">
              <span className="learning-path-icon"><BookOpenCheck size={24} aria-hidden="true" /></span>
              <h2 id="learning-path-title">Bắt đầu với từ vựng</h2>
              <p>Quan sát ký hiệu, ghi nhớ nghĩa và chuyển sang từ tiếp theo.</p>
              {overview.decks.length > 0 && (
                <div className="learning-path-deck">
                  <SelectControl
                    id="learning-deck"
                    label="Chọn chủ đề học"
                    value={selectedDeck?.id ?? ''}
                    options={overview.decks.map(deck => ({ value: deck.id, label: deck.title }))}
                    onChange={setSelectedDeckId}
                    fullWidth
                    readOnlyWhenSingle
                  />
                  {selectedDeck && <p className="learning-path-meta">{selectedDeck.totalCards} ký hiệu{selectedDeck.canPractice ? '' : ' · Chưa mở khóa'}</p>}
                </div>
              )}
              {canStart ? (
                <Link className="learning-path-primary" to={`/flashcards/study?deckId=${deckQuery}`}>
                  Bắt đầu học <ChevronRight size={20} aria-hidden="true" />
                </Link>
              ) : (
                <p className="learning-path-empty" role="status">Chủ đề này chưa có bài học khả dụng. Hãy chọn chủ đề khác.</p>
              )}
              {canStart && (
                <Link className="learning-path-subtle" to={`/flashcards/practice?deckId=${deckQuery}`}>
                  Đã học rồi? Vào luyện tập
                </Link>
              )}
            </section>

            <section className="learning-path-more" aria-label="Nội dung học khác">
              <Link className="learning-path-row" to="/flashcards/sentences">
                <span><strong>Học câu mẫu</strong><small>Ứng dụng ký hiệu vào giao tiếp</small></span>
                <ChevronRight size={20} aria-hidden="true" />
              </Link>
              <Link className="learning-path-row" to="/learning/progress">
                <span><strong>Tiến độ của bạn</strong><small>{overview.progress ? `${overview.progress.learned} ký hiệu đã ôn · ${overview.progress.mastered} đã nhớ` : 'Xem kết quả học tập'}</small></span>
                <ChevronRight size={20} aria-hidden="true" />
              </Link>
            </section>
          </>
        )}
      </div>
    </AppScreen>
  )
}
