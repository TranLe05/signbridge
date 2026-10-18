import { Check, ChevronLeft } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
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

  const [config] = useState(getContributionUploadConfiguration)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [videoError, setVideoError] = useState('')
  const [meaning, setMeaning] = useState('')
  const [contentType, setContentType] =
    useState<ContributionContentType>('word')
  const [region, setRegion] =
    useState<ContributionRegion>('unknown')

  const [consents, setConsents] = useState<ContributionConsents>({
    storage: false,
    qa: false,
    training: false,
    commercial: false,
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
      videoUrl &&
      !videoError &&
      meaning.trim() &&
      requiredConsentsAccepted,
  )

  useEffect(() => {
    if (!draft || receipt) return

    const url = URL.createObjectURL(draft.video)
    setVideoUrl(url)

    return () => URL.revokeObjectURL(url)
  }, [draft, receipt])

  useEffect(() => {
    return () => {
      const controller = controllerRef.current
      controllerRef.current = null
      controller?.abort()
    }
  }, [])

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
    if (!config || !draft || controllerRef.current || receipt) {
      return
    }

    if (!attemptRef.current && !canSubmit) return

    if (!attemptRef.current) {
      attemptRef.current = Object.freeze({
        clientRequestId: crypto.randomUUID(),
        video: draft.video,
        durationSeconds: draft.durationSeconds,
        meaning: meaning.trim(),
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
        'Chưa xác nhận được kết quả gửi. Video có thể đã đến ' +
          'máy chủ. Thử lại sẽ sử dụng cùng mã yêu cầu để tránh ' +
          'tạo đóng góp trùng.',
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
      <AppScreen activeNavigation="profile" showNavigation={false}>
        <div className="contribution-success-page">
          <div className="contribution-success-icon" aria-hidden="true">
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
            <small>Việc gửi video chưa đồng nghĩa được cộng điểm.</small>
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
    <AppScreen activeNavigation="profile" showNavigation={false}>
      <div className="contribution-submit-page">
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
              Video chưa được quay hoặc đã mất sau khi tải lại
              trang. Hãy quay video trước khi tiếp tục.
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

              {videoUrl ? (
                <video
                  src={videoUrl}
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
              ) : (
                <p role="status">Đang chuẩn bị video…</p>
              )}

              <small>
                Thời lượng khoảng{' '}
                {Math.max(1, Math.round(draft.durationSeconds))} giây
              </small>
            </section>

            {videoError && (
              <p role="alert" style={{ color: '#b91c1c' }}>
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
                placeholder="Ví dụ: Xin chào"
                onChange={(event) => setMeaning(event.target.value)}
              />

              <fieldset disabled={locked}>
                <legend>Loại nội dung</legend>

                <div className="contribution-choice-grid">
                  {CONTENT_TYPES.map((option) => (
                    <label
                      key={option.value}
                      className={
                        contentType === option.value ? 'is-selected' : ''
                      }
                    >
                      <input
                        type="radio"
                        name="content-type"
                        value={option.value}
                        checked={contentType === option.value}
                        onChange={() => setContentType(option.value)}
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
                  {REGIONS.map((option) => (
                    <label
                      key={option.value}
                      className={
                        region === option.value ? 'is-selected' : ''
                      }
                    >
                      <input
                        type="radio"
                        name="region"
                        value={option.value}
                        checked={region === option.value}
                        onChange={() => setRegion(option.value)}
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

                <p style={{ fontSize: 12, lineHeight: 1.6 }}>
                  Mỗi mục đích có lựa chọn riêng. Chọn một mục
                  không tự động đồng ý với những mục khác.
                </p>

                {CONSENT_OPTIONS.map((option) => {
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
                        checked={consents[option.purpose]}
                        onChange={(event) => {
                          const checked = event.target.checked

                          setConsents((current) => ({
                            ...current,
                            [option.purpose]: checked,
                          }))
                        }}
                      />

                      <span>
                        <strong>
                          {option.title}
                          {required ? ' — bắt buộc để gửi' : ''}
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
                    Chính sách sử dụng video — {config.policy.version}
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
                <p role="alert" style={{ color: '#b91c1c' }}>
                  {error}
                </p>
              )}

              {state === 'failed' ? (
                <button
                  className="contribution-submit-button"
                  type="button"
                  onClick={() => void sendContribution()}
                >
                  Thử lại với cùng yêu cầu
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