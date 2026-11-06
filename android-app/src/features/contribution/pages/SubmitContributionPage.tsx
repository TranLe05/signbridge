import { loadContributionUploadConfiguration } from '../contribution.backend'

import { Check, ChevronLeft } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import { getSigns } from '../../dictionary/catalog.service'
import type { CatalogSign } from '../../dictionary/catalog.type'

import {
  clearContributionDraft,
  getContributionDraft,
  type ContributionDraft,
} from '../contribution.draft'
import {
  getContributionUploadConfiguration,
  submitContribution,
  type ContributionConsents,
  type ContributionContentType,
  type ContributionPurpose,
  type ContributionReceipt,
  type ContributionRegion,
  type ContributionSubmission,
} from '../contribution.service'

import '../contribution.css'

type SubmitState = 'idle' | 'sending' | 'failed'
type SearchState = 'idle' | 'loading' | 'ready' | 'error'

const CONTENT_TYPES: ReadonlyArray<{
  value: ContributionContentType
  label: string
}> = [
  { value: 'word', label: 'Từ' },
  { value: 'phrase', label: 'Cụm từ' },
]

const REGIONS: ReadonlyArray<{
  value: ContributionRegion
  label: string
}> = [
  { value: 'north', label: 'Miền Bắc' },
  { value: 'central', label: 'Miền Trung' },
  { value: 'south', label: 'Miền Nam' },
  { value: 'unknown', label: 'Không xác định' },
]

const CONSENT_OPTIONS: ReadonlyArray<{
  purpose: ContributionPurpose
  title: string
  description: string
}> = [
  {
    purpose: 'storage',
    title: 'Lưu trữ video',
    description:
      'Cho phép SignBridge lưu video và thông tin mô tả đi kèm.',
  },
  {
    purpose: 'qa',
    title: 'Kiểm định chất lượng',
    description:
      'Cho phép người được phân quyền xem và đánh giá ' +
      'chất lượng video, nhãn và ký hiệu.',
  },
  {
    purpose: 'training',
    title: 'Huấn luyện và cải thiện mô hình',
    description:
      'Cho phép sử dụng video để huấn luyện, tinh chỉnh ' +
      'và đánh giá mô hình nhận diện ngôn ngữ ký hiệu.',
  },
  {
    purpose: 'motion',
    title: 'Chuyển thành motion trong từ điển',
    description: 'Cho phép chuyển video đã được duyệt thành chuyển động avatar và hiển thị trong từ điển. Video gốc vẫn riêng tư; bạn có thể rút lại lựa chọn.',
  },
  {
    purpose: 'commercial',
    title: 'Sử dụng cho mục đích thương mại',
    description:
      'Cho phép sử dụng video cho mục đích thương mại ' +
      'trong phạm vi chính sách được công bố.',
  },
]

function readDraftId(value: unknown): string | null {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('draftId' in value) ||
    typeof value.draftId !== 'string'
  ) {
    return null
  }

  return value.draftId
}

export function SubmitContributionPage() {
  const location = useLocation()
  const draftId = readDraftId(location.state)
  const draft = draftId ? getContributionDraft(draftId) : null

  return (
    <ContributionSubmitForm
      key={location.key}
      draft={draft}
    />
  )
}

function ContributionSubmitForm({
  draft,
}: {
  draft: ContributionDraft | null
}) {
  const navigate = useNavigate()

  const [config, setConfig] = useState(getContributionUploadConfiguration)
  const [policyError, setPolicyError] = useState('')
  const [policyAttempt, setPolicyAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void loadContributionUploadConfiguration(controller.signal).then(value => { if (!controller.signal.aborted) setConfig(value) }).catch(error => { if (!controller.signal.aborted) setPolicyError(error instanceof Error ? error.message : 'Chưa tải được chính sách đóng góp.') })
    return () => controller.abort()
  }, [policyAttempt])
  const videoRef = useRef<HTMLVideoElement>(null)
  const [videoReady, setVideoReady] = useState(false)
  const [videoError, setVideoError] = useState('')

  const [meaning, setMeaning] = useState('')
  const [selectedSign, setSelectedSign] =
    useState<CatalogSign | null>(null)
  const [searchResults, setSearchResults] =
    useState<CatalogSign[]>([])
  const [searchState, setSearchState] =
    useState<SearchState>('idle')
  const [searchError, setSearchError] = useState('')

  const [contentType, setContentType] =
    useState<ContributionContentType>('word')
  const [region, setRegion] =
    useState<ContributionRegion>('unknown')

  const [consents, setConsents] = useState<ContributionConsents>({
    storage: false,
    qa: false,
    training: false,
    commercial: false,
    motion: false,
  })

  const [state, setState] = useState<SubmitState>('idle')
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [receipt, setReceipt] =
    useState<ContributionReceipt | null>(null)

  const attemptRef = useRef<ContributionSubmission | null>(null)
  const controllerRef = useRef<AbortController | null>(null)

  const sending = state === 'sending'
  const locked = state !== 'idle'

  const requiredConsentsAccepted =
    config?.policy.requiredPurposes.every(
      (purpose) => consents[purpose],
    ) ?? false

  const canSubmit = Boolean(
    config &&
    draft &&
    videoReady &&
    !videoError &&
    selectedSign &&
    meaning.trim() &&
    requiredConsentsAccepted,
  )

  useEffect(() => {
    if (!draft || receipt) return

    const url = URL.createObjectURL(draft.video)
    const element = videoRef.current
    if (!element) {
      URL.revokeObjectURL(url)
      return
    }
    element.src = url

    return () => {
      element.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [draft, receipt])

  useEffect(() => {
    return () => {
      const controller = controllerRef.current
      controllerRef.current = null
      controller?.abort()
    }
  }, [])

  // Tìm ký hiệu thật từ Catalog, có debounce và hủy request cũ.
  useEffect(() => {
    const query = meaning.trim()

    if (!draft || locked || selectedSign || query.length < 2) {
      return
    }

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setSearchState('loading')
      setSearchError('')

      try {
        const result = await getSigns(
          {
            q: query,
            page: 1,
            pageSize: 20,
          },
          controller.signal,
        )

        if (controller.signal.aborted) return

        setSearchResults(result.items)
        setSearchState('ready')
      } catch (err) {
        if (controller.signal.aborted) return

        setSearchResults([])
        setSearchState('error')
        setSearchError(
          err instanceof Error
            ? err.message
            : 'Không tìm được ký hiệu.',
        )
      }
    }, 350)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [meaning, draft, locked, selectedSign])

  function changeMeaning(value: string) {
    setMeaning(value)
    setSelectedSign(null)
    setSearchResults([])
    setSearchState('idle')
    setSearchError('')
  }

  function selectSign(sign: CatalogSign) {
    setSelectedSign(sign)
    setMeaning(sign.word)
    setSearchResults([])
    setSearchState('idle')
    setSearchError('')
  }

  function returnToRecording() {
    if (controllerRef.current) return

    if (draft) {
      clearContributionDraft(draft.id)
    }

    navigate('/contribute/record', { replace: true })
  }

  function discardDraft() {
    if (controllerRef.current) return

    if (draft) {
      clearContributionDraft(draft.id)
    }

    navigate('/contribute', { replace: true })
  }

  async function sendContribution() {
    if (
      !config ||
      !draft ||
      !selectedSign ||
      controllerRef.current ||
      receipt
    ) {
      return
    }

    if (!attemptRef.current && !canSubmit) return

    if (!attemptRef.current) {
      attemptRef.current = Object.freeze({
        clientRequestId: crypto.randomUUID(),
        signId: selectedSign.id,
        video: draft.video,
        durationSeconds: draft.durationSeconds,
        meaning: selectedSign.word,
        contentType,
        region,
        policyVersion: config.policy.version,
        consents: Object.freeze({ ...consents }),
      })
    }

    const submission = attemptRef.current
    const controller = new AbortController()

    controllerRef.current = controller
    setState('sending')
    setProgress(null)
    setError('')

    const timeout = window.setTimeout(() => {
      controller.abort()
    }, 60_000)

    try {
      const result = await submitContribution(config, submission, {
        signal: controller.signal,
        onProgress(loaded, total) {
          if (
            controllerRef.current !== controller ||
            controller.signal.aborted
          ) {
            return
          }

          if (total === undefined) {
            setProgress(null)
            return
          }

          const percentage = Math.min(
            100,
            Math.max(0, Math.floor((loaded / total) * 100)),
          )

          setProgress((current) =>
            Math.max(current ?? 0, percentage),
          )
        },
      })

      if (controllerRef.current !== controller) return

      clearContributionDraft(draft.id)
      setReceipt(result)
    } catch {
      if (controllerRef.current !== controller) return

      setState('failed')
      setError(
        'Chưa xác nhận được kết quả gửi. Không nên ' +
        'tạo yêu cầu mới cho đến khi xác minh trạng thái trên máy chủ.',
      )
    } finally {
      window.clearTimeout(timeout)

      if (controllerRef.current === controller) {
        controllerRef.current = null
      }
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (state !== 'idle') return

    void sendContribution()
  }

  if (receipt) {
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
            <Check size={30} strokeWidth={2.5} />
          </div>

          <h1>Đã tiếp nhận đóng góp</h1>
          <p>
            Máy chủ đã xác nhận tiếp nhận video.
            Đóng góp đang chờ kiểm định.
          </p>

          <section className="contribution-success-card">
            <span>Trạng thái</span>
            <strong>Chờ kiểm định</strong>
            <small>
              Việc gửi video chưa đồng nghĩa được cộng điểm.
            </small>
          </section>

          <p style={{ overflowWrap: 'anywhere' }}>
            Mã đóng góp: {receipt.id}
          </p>

          <div className="contribution-success-actions">
            <button
              className="contribution-primary-button"
              type="button"
              onClick={() =>
                navigate('/contribute/record', { replace: true })
              }
            >
              Đóng góp thêm
            </button>

            <button
              className="contribution-secondary-button"
              type="button"
              onClick={() =>
                navigate('/contribute', { replace: true })
              }
            >
              Về trung tâm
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
        {policyError && <p role="alert">{policyError} <button className="catalog-button" type="button" onClick={() => { setPolicyError(''); setPolicyAttempt(x => x + 1) }}>Tải lại chính sách</button></p>}
        {!config && !policyError && <p role="status">Đang tải chính sách đóng góp…</p>}
        <header className="contribution-header">
          <button
            className="contribution-back"
            type="button"
            aria-label="Quay lại màn quay video"
            disabled={locked}
            onClick={returnToRecording}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Hoàn tất đóng góp</h1>
        </header>

        {!draft ? (
          <section className="contribution-record-guide">
            <h2>Chưa có video để gửi</h2>
            <p>
              Video chưa được quay hoặc đã mất sau khi tải
              lại trang. Hãy quay video trước khi tiếp tục.
            </p>

            <button
              className="contribution-primary-button"
              type="button"
              onClick={returnToRecording}
            >
              Quay video
            </button>
          </section>
        ) : (
          <>
            <section className="contribution-video-preview">
              <span>VIDEO CỦA BẠN</span>

              <video
                ref={videoRef}
                onLoadedData={() => setVideoReady(true)}
                controls
                playsInline
                preload="metadata"
                aria-label="Xem lại video đóng góp"
                onError={() =>
                  setVideoError(
                    'Không phát được video. Vui lòng quay lại.',
                  )
                }
                style={{
                  display: 'block',
                  width: '100%',
                  maxHeight: 360,
                  margin: '12px 0',
                  borderRadius: 10,
                  background: '#111827',
                }}
              />
              {!videoReady && !videoError && (
                <p role="status">Đang chuẩn bị video…</p>
              )}

              <small>
                Thời lượng khoảng{' '}
                {Math.max(
                  1,
                  Math.round(draft.durationSeconds),
                )}{' '}
                giây
              </small>
            </section>

            {videoError && (
              <p
                role="alert"
                style={{ color: '#b91c1c' }}
              >
                {videoError}
              </p>
            )}

            <form
              className="contribution-submit-form"
              onSubmit={handleSubmit}
              aria-busy={sending}
            >
              <label htmlFor="contribution-meaning">
                Video này thể hiện từ hoặc cụm từ nào?
              </label>

              <input
                id="contribution-meaning"
                type="text"
                value={meaning}
                disabled={locked}
                placeholder="Nhập để tìm ký hiệu, ví dụ: Xin chào"
                autoComplete="off"
                onChange={(event) =>
                  changeMeaning(event.target.value)
                }
              />

              {selectedSign ? (
                <div
                  className="contribution-record-guide"
                  role="status"
                  style={{ marginTop: 12 }}
                >
                  <strong>
                    Đã chọn: {selectedSign.word}
                  </strong>

                  <p>
                    Chủ đề: {selectedSign.category.name}
                  </p>

                  <small
                    style={{
                      display: 'block',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    Mã ký hiệu: {selectedSign.id}
                  </small>

                  <button
                    className="contribution-secondary-button"
                    type="button"
                    disabled={locked}
                    onClick={() => changeMeaning('')}
                    style={{ marginTop: 10 }}
                  >
                    Chọn ký hiệu khác
                  </button>
                </div>
              ) : (
                <section
                  aria-label="Kết quả tìm kiếm ký hiệu"
                  style={{ marginTop: 12 }}
                >
                  {meaning.trim().length < 2 ? (
                    <p>
                      Nhập ít nhất 2 ký tự để tìm ký hiệu
                      trong từ điển.
                    </p>
                  ) : searchState === 'loading' ? (
                    <p role="status">
                      Đang tìm ký hiệu…
                    </p>
                  ) : searchState === 'error' ? (
                    <p role="alert" className="field-error">
                      {searchError}
                    </p>
                  ) : searchState === 'ready' &&
                    searchResults.length === 0 ? (
                    <p role="status">
                      Không tìm thấy ký hiệu phù hợp.
                      Hiện chỉ hỗ trợ đóng góp video
                      cho ký hiệu đã có trong từ điển.
                    </p>
                  ) : (
                    <div
                      style={{
                        display: 'grid',
                        gap: 8,
                      }}
                    >
                      {searchResults.map((sign) => (
                        <button
                          key={sign.id}
                          type="button"
                          disabled={locked}
                          onClick={() => selectSign(sign)}
                          style={{
                            padding: 12,
                            border: '1px solid #d7e3e0',
                            borderRadius: 10,
                            textAlign: 'left',
                            background: '#ffffff',
                            color: '#102321',
                            cursor: 'pointer',
                          }}
                        >
                          <strong>{sign.word}</strong>
                          <small
                            style={{
                              display: 'block',
                              marginTop: 4,
                            }}
                          >
                            {sign.category.name}
                            {' · '}
                            {sign.region}
                          </small>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )}

              <fieldset disabled={locked}>
                <legend>Loại nội dung</legend>

                <div className="contribution-choice-grid">
                  {CONTENT_TYPES.map((option) => (
                    <label
                      key={option.value}
                      className={
                        contentType === option.value
                          ? 'is-selected'
                          : ''
                      }
                    >
                      <input
                        type="radio"
                        name="content-type"
                        value={option.value}
                        checked={contentType === option.value}
                        onChange={() =>
                          setContentType(option.value)
                        }
                        style={{
                          position: 'static',
                          opacity: 1,
                          marginRight: 8,
                        }}
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset disabled={locked}>
                <legend>Biến thể vùng miền</legend>

                <div className="contribution-region-grid">
                  {REGIONS.filter(option => option.value === 'unknown' || !config?.policy.supportedRegions || config.policy.supportedRegions.includes(option.value)).map((option) => (
                    <label
                      key={option.value}
                      className={
                        region === option.value
                          ? 'is-selected'
                          : ''
                      }
                    >
                      <input
                        type="radio"
                        name="region"
                        value={option.value}
                        checked={region === option.value}
                        onChange={() =>
                          setRegion(option.value)
                        }
                        style={{
                          position: 'static',
                          opacity: 1,
                          marginRight: 8,
                        }}
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset disabled={locked}>
                <legend>Lựa chọn sử dụng video</legend>

                <p
                  style={{
                    fontSize: 12,
                    lineHeight: 1.6,
                  }}
                >
                  Mỗi mục đích có lựa chọn riêng. Chọn
                  một mục không tự động đồng ý với
                  những mục khác.
                </p>

                {CONSENT_OPTIONS.filter(option => !config?.policy.availablePurposes || config.policy.availablePurposes.includes(option.purpose)).map((option) => {
                  const required =
                    config?.policy.requiredPurposes.includes(
                      option.purpose,
                    ) ?? false

                  return (
                    <label
                      key={option.purpose}
                      className="contribution-consent"
                    >
                      <input
                        type="checkbox"
                        disabled={locked}
                        checked={consents[option.purpose] === true}
                        onChange={(event) => {
                          setConsents((current) => ({
                            ...current,
                            [option.purpose]:
                              event.target.checked,
                          }))
                        }}
                      />

                      <span>
                        <strong>
                          {option.title}
                          {required
                            ? ' — bắt buộc để gửi'
                            : ''}
                        </strong>
                        <br />
                        {option.description}
                      </span>
                    </label>
                  )
                })}
              </fieldset>

              {config ? (
                <details style={{ marginTop: 16 }}>
                  <summary>
                    Chính sách sử dụng video —{' '}
                    {config.policy.version}
                  </summary>

                  <p
                    style={{
                      whiteSpace: 'pre-wrap',
                      overflowWrap: 'anywhere',
                      fontSize: 12,
                      lineHeight: 1.7,
                    }}
                  >
                    {config.policy.text}
                  </p>
                </details>
              ) : (
                <p
                  role="status"
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: '#fff3d0',
                    color: '#72551a',
                    fontSize: 12,
                    lineHeight: 1.6,
                  }}
                >
                  Chức năng gửi đóng góp hiện chưa sẵn sàng.
                  Video và các lựa chọn chưa được gửi.
                  Chính sách sử dụng video sẽ được cung cấp
                  trước khi bật gửi.
                </p>
              )}

              {sending && (
                <div
                  role="status"
                  aria-live="polite"
                  style={{ marginTop: 16 }}
                >
                  <p>
                    {progress === 100
                      ? 'Đã truyền video, đang chờ máy chủ xác nhận…'
                      : progress === null
                        ? 'Đang gửi video…'
                        : `Đang gửi video: ${progress}%`}
                  </p>

                  <progress
                    aria-label="Tiến độ gửi video"
                    max={100}
                    value={progress ?? undefined}
                    style={{ width: '100%' }}
                  />
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  style={{ color: '#b91c1c' }}
                >
                  {error}
                </p>
              )}

              {state === 'failed' ? (
                <button
                  className="contribution-submit-button"
                  type="button"
                  disabled
                >
                  Chưa thể thử lại an toàn
                </button>
              ) : (
                <button
                  className="contribution-submit-button"
                  type="submit"
                  disabled={!canSubmit || sending}
                >
                  {sending
                    ? 'Đang gửi…'
                    : config
                      ? 'Gửi đóng góp'
                      : 'Gửi đóng góp — chưa sẵn sàng'}
                </button>
              )}
            </form>

            {state === 'idle' && (
              <div className="contribution-record-actions">
                <button
                  className="contribution-secondary-button"
                  type="button"
                  onClick={returnToRecording}
                >
                  Quay video khác
                </button>

                <button
                  className="contribution-secondary-button"
                  type="button"
                  onClick={discardDraft}
                >
                  Hủy đóng góp
                </button>
              </div>
            )}

            <p className="contribution-record-note">
              {locked
                ? 'Giữ trang đang mở để theo dõi kết quả gửi.'
                : 'Video được giữ tạm trong trang đang mở. ' +
                  'Tải lại trang sẽ làm mất video chưa gửi.'}
            </p>
          </>
        )}
      </div>
    </AppScreen>
  )
}
