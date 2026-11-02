import { SkipBack, SkipForward, Play, Pause, RotateCcw } from 'lucide-react'
import { loadAccessibilityPreferences } from '../settings/accessibility.preferences'
import type { SequencePlaybackSpeed } from './sequence-playback.adapter'
import { useCallback, useEffect, useRef, useState, useReducer } from 'react'
import { SequenceVideoBuffer } from './SequenceVideoBuffer'
import { activeRenderer, canStartPlaylist, initialPlaylistState, reducePlaylist } from './playlist-state'
import { PreparedSequenceAvatar } from './PreparedSequenceAvatar'
import { loadSequenceMedia, type SequenceMediaStep } from './sequence-media.service'
import type { TextToSignResult } from './text-to-sign.service'

export function SignSequencePreview({ result, preparedSteps, onClose }: { result: TextToSignResult; preparedSteps?: SequenceMediaStep[]; onClose?: () => void }) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(preparedSteps ? 'ready' : 'loading')
  const [steps, setSteps] = useState<SequenceMediaStep[]>(preparedSteps ?? [])
  const [attempt, setAttempt] = useState(0)
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => { headingRef.current?.focus() }, [])
  useEffect(() => {
    if (preparedSteps && attempt === 0) return
    const controller = new AbortController()
    void loadSequenceMedia(result, controller.signal).then(value => {
      if (controller.signal.aborted) return
      setSteps(value)
      setState('ready')
    }).catch(() => { if (!controller.signal.aborted) setState('error') })
    return () => controller.abort()
  }, [result, attempt, preparedSteps])
  return (
    <section className="sign-sequence-preview" aria-labelledby="sign-sequence-heading">
      <header className="composition-row">
        <h2 id="sign-sequence-heading" ref={headingRef} tabIndex={-1}>Xem chuỗi ký hiệu</h2>
        {onClose && <button type="button" className="composition-link" onClick={onClose}>Đóng</button>}
      </header>
      {state === 'loading' && <p role="status">Đang tải ký hiệu…</p>}
      {state === 'error' && <p role="alert">Chưa tải được nội dung. <button type="button" onClick={() => { setState('loading'); setAttempt(x => x + 1) }}>Tải lại</button></p>}
      {state === 'ready' && <SequencePlaylist key={attempt} steps={steps} onRetry={() => { setState('loading'); setAttempt(x => x + 1) }} />}
    </section>
  )
}

function SequencePlaylist({ steps, onRetry }: { steps: SequenceMediaStep[]; onRetry: () => void }) {
  const playable = steps.filter(step => step.motions.length || step.video)
  const missing = steps.filter(step => !step.motions.length && !step.video)
  const [state, dispatch] = useReducer((previous: ReturnType<typeof initialPlaylistState>, action: Parameters<typeof reducePlaylist>[1]) => reducePlaylist(previous, action, playable), undefined, initialPlaylistState)
  const { index, revision, playing, ended, avatarAttempt } = state
  const [speed, setSpeed] = useState<SequencePlaybackSpeed>(() => loadAccessibilityPreferences().avatarSpeed)
  const videoMode = activeRenderer(state, playable) === 'video'
  const videoEnded = useCallback(() => dispatch({ type: 'ended', owner: { renderer: 'video', index, revision } }), [index, revision, dispatch])
  const avatarEnded = useCallback(() => dispatch({ type: 'ended', owner: { renderer: 'avatar', index, revision } }), [index, revision, dispatch])
  const videoReady = useCallback((ready: boolean) => dispatch({ type: 'video-ready', owner: { renderer: 'video', index, revision }, ready }), [index, revision, dispatch])
  const videoError = useCallback(() => dispatch({ type: 'video-error', owner: { renderer: 'video', index, revision } }), [index, revision, dispatch])
  const avatarReady = useCallback((ready: boolean) => dispatch({ type: 'avatar-ready', ready, attempt: avatarAttempt }), [avatarAttempt, dispatch])
  const avatarError = useCallback((message: string) => dispatch({ type: 'avatar-error', message, attempt: avatarAttempt }), [avatarAttempt, dispatch])
  if (!playable.length) return <p role="status">Chưa có nội dung để phát cho các từ này. <button type="button" className="composition-link" onClick={onRetry}>Tải lại</button></p>
  const current = playable[index]
  return (
    <>
      {missing.length > 0 && <p className="composition-note" role="status">Chỉ phát phần có sẵn. Chưa có hoặc chưa tải được: {missing.map(step => step.token).join(', ')}.</p>}
      <p className="composition-step" aria-live="polite">{index + 1}/{playable.length} · {current.token}</p>
      <SequenceVideoBuffer items={playable.map(step => step.video ? { url: step.video.videoUrl, label: step.token } : null)} index={index} revision={revision}
        visible={videoMode} playing={playing && videoMode} speed={speed} onEnded={videoEnded} onError={videoError} onReady={videoReady} />
      {playable.some(step => step.motions.length) && <PreparedSequenceAvatar key={avatarAttempt} steps={playable} index={index} revision={revision} playing={playing && !videoMode} speed={speed}
        visible={!videoMode} onReady={avatarReady} onEnded={avatarEnded} onUnavailable={avatarError} />}
      <div className="composition-actions playback-mode" role="group" aria-label="Chế độ phát">
        <button type="button" aria-pressed={!videoMode} disabled={!current.motions.length} className={!videoMode ? 'composition-primary' : ''} onClick={() => dispatch({ type: 'switch', renderer: 'avatar' })}>Xem avatar</button>
        <button type="button" aria-pressed={videoMode} disabled={!current.video} className={videoMode ? 'composition-primary' : ''} onClick={() => dispatch({ type: 'switch', renderer: 'video' })}>Xem video</button>
      </div>
      {videoMode && state.avatarError && <p className="composition-note" role="status">Avatar gặp lỗi. Chọn Xem avatar để thử khởi tạo lại.</p>}
      <div className="composition-actions playback-icon-controls" role="group" aria-label="Điều khiển chuỗi ký hiệu">
        <button type="button" aria-label="Ký hiệu trước" title="Ký hiệu trước" disabled={index === 0} onClick={() => dispatch({ type: 'move', index: index - 1 })}><SkipBack size={20} fill="currentColor" aria-hidden="true" /></button>
        <button type="button" className="composition-primary" aria-label={playing ? 'Tạm dừng' : ended ? 'Phát lại' : 'Phát'} title={playing ? 'Tạm dừng' : ended ? 'Phát lại' : 'Phát'} disabled={!playing && !canStartPlaylist(state, playable)} onClick={() => dispatch({ type: 'toggle' })}>{playing ? <Pause size={22} fill="currentColor" aria-hidden="true" /> : ended ? <RotateCcw size={22} aria-hidden="true" /> : <Play size={22} fill="currentColor" aria-hidden="true" />}</button>
        <button type="button" aria-label="Ký hiệu tiếp theo" title="Ký hiệu tiếp theo" disabled={index + 1 === playable.length} onClick={() => dispatch({ type: 'move', index: index + 1 })}><SkipForward size={20} fill="currentColor" aria-hidden="true" /></button>
        <button type="button" aria-label={`Tốc độ phát ${speed}×`} title="Thay đổi tốc độ phát" onClick={() => setSpeed(value => value === 0.5 ? 1 : value === 1 ? 1.5 : 0.5)}>{speed}×</button>
      </div>
      {ended && <p className="composition-note" role="status">Đã xem hết phần có sẵn.</p>}
    </>
  )
}
