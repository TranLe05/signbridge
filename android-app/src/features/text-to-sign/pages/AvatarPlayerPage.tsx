import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  ChevronLeft,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import {
  getAccessibilityFontSize,
  loadAccessibilityPreferences,
  type AccessibilityPreferences,
} from '../../settings/accessibility.preferences'
import {
  buildSequenceClips,
  getSequencePlaybackAdapter,
  parseAvatarSequence,
  parseSequencePlaybackSnapshot,
  type SequenceClipReference,
  type SequencePlayback,
  type SequencePlaybackAdapter,
  type SequencePlaybackSnapshot,
  type SequencePlaybackSpeed,
} from '../sequence-playback.adapter'
import type { TextToSignResult } from '../text-to-sign.service'

import '../avatar-player.css'

type PlayerPhase =
  | 'loading'
  | 'ready'
  | 'missing'
  | 'unavailable'
  | 'error'

interface ActivePlayer {
  controller: AbortController
  playback: SequencePlayback | null
  timer: number | null
  disposed: boolean
  busy: boolean
}

const SPEEDS: readonly SequencePlaybackSpeed[] = [0.5, 1, 1.5]

function disposePlayback(playback: SequencePlayback | null): void {
  try {
    playback?.dispose()
  } catch {
    // Tiếp tục cleanup nếu renderer gặp lỗi khi dispose.
  }
}

function closePlayer(player: ActivePlayer | null): void {
  if (!player || player.disposed) return

  player.disposed = true

  if (player.timer !== null) {
    window.clearTimeout(player.timer)
    player.timer = null
  }

  player.controller.abort()
  disposePlayback(player.playback)
  player.playback = null
}

function readSequence(value: unknown): TextToSignResult | null {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('sequence' in value)
  ) {
    return null
  }

  try {
    return parseAvatarSequence(value.sequence)
  } catch {
    return null
  }
}

export function AvatarPlayerPage() {
  const navigate = useNavigate()
  const location = useLocation()

  const [preferences] = useState(loadAccessibilityPreferences)

  const sequence = useMemo(
    () => readSequence(location.state),
    [location.state],
  )

  if (!sequence) {
    return (
      <AppScreen activeNavigation="home">
        <div className="avatar-page">
          <header className="avatar-header">
            <button
              className="avatar-back-button"
              type="button"
              aria-label="Quay lại màn nhập văn bản"
              onClick={() =>
                navigate('/text-to-sign', { replace: true })
              }
            >
              <ChevronLeft size={22} strokeWidth={2.4} />
            </button>

            <h1>Avatar ký hiệu</h1>
          </header>

          <section className="avatar-stage">
            <span className="avatar-stage__label">
              CHƯA CÓ CHUỖI KÝ HIỆU
            </span>

            <p
              style={{
                textAlign: 'center',
                lineHeight: 1.7,
                fontSize: getAccessibilityFontSize(
                  preferences.textSize,
                ),
              }}
            >
              Hãy chuyển văn bản thành chuỗi ký hiệu trước
              khi mở trình phát avatar.
            </p>
          </section>

          <button
            className="avatar-edit-button"
            type="button"
            onClick={() =>
              navigate('/text-to-sign', { replace: true })
            }
          >
            Nhập văn bản
          </button>
        </div>
      </AppScreen>
    )
  }

  return (
    <AvatarSequencePlayer
      key={location.key}
      sequence={sequence}
      preferences={preferences}
    />
  )
}

function AvatarSequencePlayer({
  sequence,
  preferences,
}: {
  sequence: TextToSignResult
  preferences: AccessibilityPreferences
}) {
  const navigate = useNavigate()

  const stageRef = useRef<HTMLElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const playerRef = useRef<ActivePlayer | null>(null)

  const [loadPhase, setPhase] = useState<PlayerPhase>('loading')
  const [snapshot, setSnapshot] =
    useState<SequencePlaybackSnapshot | null>(null)
  const [error, setError] = useState('')
  const [fullscreenError, setFullscreenError] = useState('')
  const [commandBusy, setCommandBusy] = useState(false)
  const [showCaption, setShowCaption] = useState(
    preferences.showCaptions,
  )
  const [retry, setRetry] = useState(0)

  const contentFontSize = getAccessibilityFontSize(
    preferences.textSize,
  )
  const defaultSpeed = preferences.avatarSpeed

  const clips = useMemo(() => {
    try {
      return buildSequenceClips(sequence)
    } catch {
      return null
    }
  }, [sequence])

  const phase: PlayerPhase = !clips || clips.length === 0
    ? 'missing' : !getSequencePlaybackAdapter() ? 'unavailable' : loadPhase

  const failPlayer = useCallback(
    (player: ActivePlayer, message: string) => {
      if (playerRef.current !== player) return

      playerRef.current = null
      closePlayer(player)

      setSnapshot(null)
      setCommandBusy(false)
      setPhase('error')
      setError(message)
    },
    [],
  )

  useEffect(() => {
    if (!clips || clips.length === 0) {
      return
    }

    const adapter = getSequencePlaybackAdapter()

    if (!adapter) {
      return
    }

    const container = containerRef.current

    if (!container) {
      return
    }

    const player: ActivePlayer = {
      controller: new AbortController(),
      playback: null,
      timer: null,
      disposed: false,
      busy: false,
    }

    playerRef.current = player

    let receivedSnapshot = false

    function isCurrent(): boolean {
      return (
        playerRef.current === player &&
        !player.disposed &&
        !player.controller.signal.aborted
      )
    }

    player.timer = window.setTimeout(() => {
      failPlayer(
        player,
        'Tải avatar quá lâu. Vui lòng thử lại.',
      )
    }, 30_000)

    async function loadPlayer(
      renderer: SequencePlaybackAdapter,
      mountElement: HTMLDivElement,
      clipReferences: readonly SequenceClipReference[],
      initialSpeed: SequencePlaybackSpeed,
    ) {
      try {
        const playback = await renderer.load(
          mountElement,
          clipReferences,
          {
            signal: player.controller.signal,

            onUpdate(value) {
              if (!isCurrent()) return

              try {
                const nextSnapshot = parseSequencePlaybackSnapshot(
                  value,
                  clipReferences.length,
                )

                receivedSnapshot = true
                setSnapshot(nextSnapshot)
              } catch {
                failPlayer(
                  player,
                  'Không đọc được trạng thái phát avatar.',
                )
              }
            },

            onError() {
              failPlayer(
                player,
                'Không tải hoặc phát được chuyển động. ' +
                  'Vui lòng thử lại.',
              )
            },
          },
        )

        if (!playback || typeof playback.dispose !== 'function') {
          throw new Error('Trình phát không hợp lệ.')
        }

        if (!isCurrent()) {
          disposePlayback(playback)
          return
        }

        player.playback = playback

        if (!receivedSnapshot) {
          failPlayer(
            player,
            'Chưa nhận được trạng thái sẵn sàng của avatar.',
          )
          return
        }

        // Áp dụng tốc độ mặc định bằng lệnh thật tới renderer.
        // Tốc độ hiển thị vẫn lấy từ snapshot renderer trả về.
        await playback.setSpeed(initialSpeed)

        if (!isCurrent()) return

        if (player.timer !== null) {
          window.clearTimeout(player.timer)
          player.timer = null
        }

        setPhase('ready')
      } catch {
        failPlayer(
          player,
          'Không tải được avatar hoặc áp dụng tốc độ phát. ' +
            'Vui lòng thử lại.',
        )
      }
    }

    void loadPlayer(adapter, container, clips, defaultSpeed)

    return () => {
      if (playerRef.current === player) {
        playerRef.current = null
      }

      closePlayer(player)
    }
  }, [clips, retry, failPlayer, defaultSpeed])

  async function runCommand(
    command: (playback: SequencePlayback) => Promise<void>,
  ) {
    const player = playerRef.current

    if (
      phase !== 'ready' ||
      !player?.playback ||
      player.disposed ||
      player.busy
    ) {
      return
    }

    player.busy = true
    setCommandBusy(true)

    try {
      await command(player.playback)
    } catch {
      failPlayer(
        player,
        'Không thực hiện được điều khiển avatar. Vui lòng tải lại.',
      )
    } finally {
      if (playerRef.current === player) {
        player.busy = false
        setCommandBusy(false)
      }
    }
  }

  function togglePlayback() {
    if (!snapshot) return

    if (snapshot.state === 'playing') {
      void runCommand((playback) => playback.pause())
    } else if (snapshot.state === 'ended') {
      void runCommand((playback) => playback.replay())
    } else {
      void runCommand((playback) => playback.play())
    }
  }

  function changeSpeed() {
    if (!snapshot) return

    const index = SPEEDS.indexOf(snapshot.speed)
    const nextSpeed = SPEEDS[(index + 1) % SPEEDS.length]

    if (nextSpeed !== undefined) {
      void runCommand((playback) => playback.setSpeed(nextSpeed))
    }
  }

  async function openFullscreen() {
    setFullscreenError('')

    const stage = stageRef.current

    if (!stage?.requestFullscreen || !document.fullscreenEnabled) {
      setFullscreenError('Trình duyệt chưa hỗ trợ toàn màn hình.')
      return
    }

    try {
      await stage.requestFullscreen()
    } catch {
      setFullscreenError('Không mở được chế độ toàn màn hình.')
    }
  }

  function returnToEditor() {
    navigate('/text-to-sign', {
      replace: true,
      state: { text: sequence.sourceText },
    })
  }

  const canControl =
    phase === 'ready' && snapshot !== null && !commandBusy

  const currentClip =
    snapshot && clips ? clips[snapshot.clipIndex] : undefined

  const stageMessage =
    phase === 'loading'
      ? 'Đang tải avatar và chuyển động…'
      : phase === 'missing'
        ? 'Chuỗi chưa có đủ ký hiệu hoặc chuyển động để phát.'
        : phase === 'unavailable'
          ? 'Trình phát avatar hiện chưa sẵn sàng.'
          : phase === 'error'
            ? error
            : null

  return (
    <AppScreen activeNavigation="home">
      <div className="avatar-page">
        <header className="avatar-header">
          <button
            className="avatar-back-button"
            type="button"
            aria-label="Quay lại màn nhập văn bản"
            onClick={returnToEditor}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Avatar ký hiệu</h1>
        </header>

        <div className="avatar-summary">
          <span>
            {sequence.sequence.length} thành phần trong chuỗi
          </span>
        </div>

        <section
          ref={stageRef}
          className="avatar-stage"
          aria-label="Trình phát avatar"
          aria-busy={phase === 'loading'}
        >
          <span className="avatar-stage__label">
            AVATAR KÝ HIỆU
          </span>

          <div
            ref={containerRef}
            style={{
              position: 'relative',
              width: '100%',
              height: 300,
            }}
          />

          {stageMessage && (
            <p
              role={phase === 'error' ? 'alert' : 'status'}
              style={{
                margin: '12px 0',
                textAlign: 'center',
                lineHeight: 1.7,
                fontSize: contentFontSize,
              }}
            >
              {stageMessage}
            </p>
          )}

          {phase === 'ready' && currentClip && (
            <>
              {showCaption && (
                <p
                  style={{
                    margin: '12px 0',
                    fontSize: contentFontSize,
                    fontWeight: 700,
                    lineHeight: 1.7,
                    textAlign: 'center',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {currentClip.caption}
                </p>
              )}

              <span className="avatar-progress">
                Chuyển động {(snapshot?.clipIndex ?? 0) + 1}
                {' / '}
                {clips?.length}
              </span>
            </>
          )}
        </section>

        <div
          className="avatar-controls"
          role="group"
          aria-label="Điều khiển avatar"
          style={{ opacity: canControl ? 1 : 0.45 }}
        >
          <button
            type="button"
            aria-label="Phát lại từ đầu"
            disabled={!canControl}
            onClick={() =>
              void runCommand((playback) => playback.replay())
            }
          >
            <RotateCcw size={18} />
          </button>

          <button
            type="button"
            aria-label="Chuyển động trước"
            disabled={
              !canControl ||
              !snapshot ||
              snapshot.clipIndex === 0
            }
            onClick={() => {
              if (!snapshot) return

              const previousIndex = snapshot.clipIndex - 1

              void runCommand((playback) =>
                playback.seekClip(previousIndex),
              )
            }}
          >
            <SkipBack size={18} fill="currentColor" />
          </button>

          <button
            className="avatar-controls__play"
            type="button"
            aria-label={
              snapshot?.state === 'playing' ? 'Tạm dừng' : 'Phát'
            }
            disabled={!canControl}
            onClick={togglePlayback}
          >
            {snapshot?.state === 'playing' ? (
              <Pause size={19} fill="currentColor" />
            ) : (
              <Play size={19} fill="currentColor" />
            )}
          </button>

          <button
            type="button"
            aria-label="Chuyển động tiếp theo"
            disabled={
              !canControl ||
              !snapshot ||
              !clips ||
              snapshot.clipIndex >= clips.length - 1
            }
            onClick={() => {
              if (!snapshot) return

              const nextIndex = snapshot.clipIndex + 1

              void runCommand((playback) =>
                playback.seekClip(nextIndex),
              )
            }}
          >
            <SkipForward size={18} fill="currentColor" />
          </button>

          <button
            className="avatar-speed-button"
            type="button"
            aria-label="Thay đổi tốc độ phát"
            disabled={!canControl}
            onClick={changeSpeed}
          >
            {snapshot ? `${snapshot.speed}×` : '—'}
          </button>

          <button
            type="button"
            aria-label="Toàn màn hình"
            disabled={!canControl || !document.fullscreenEnabled}
            onClick={() => void openFullscreen()}
          >
            <Maximize2 size={17} />
          </button>
        </div>

        {phase === 'ready' && (
          <button
            className="avatar-edit-button"
            type="button"
            aria-pressed={showCaption}
            onClick={() => setShowCaption((value) => !value)}
          >
            {showCaption ? 'Ẩn phụ đề' : 'Hiện phụ đề'}
          </button>
        )}

        {(phase === 'error' || phase === 'unavailable') && (
          <button
            className="avatar-edit-button"
            type="button"
            onClick={() => {
              setSnapshot(null)
              setCommandBusy(false)
              setError('')
              setFullscreenError('')
              setPhase('loading')
              setRetry((value) => value + 1)
            }}
          >
            Thử tải lại
          </button>
        )}

        {phase === 'missing' && (
          <p className="avatar-unsupported-note">
            Chưa thể phát đầy đủ chuỗi này.
            Các thành phần thiếu không được tự động bỏ qua.
          </p>
        )}

        {fullscreenError && (
          <p role="alert" className="avatar-unsupported-note">
            {fullscreenError}
          </p>
        )}

        <p
          className="avatar-unsupported-note"
          style={{
            overflowWrap: 'anywhere',
            fontSize: contentFontSize,
          }}
        >
          Văn bản: {sequence.sourceText}
        </p>

        <button
          className="avatar-edit-button"
          type="button"
          onClick={returnToEditor}
        >
          Chỉnh sửa văn bản
        </button>
      </div>
    </AppScreen>
  )
}