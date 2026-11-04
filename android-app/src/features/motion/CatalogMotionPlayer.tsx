import { SelectControl } from '../../components/forms/SelectControl'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type {
  CatalogMotion,
} from '../dictionary/catalog.type'
import {
  getSequencePlaybackAdapter,
  parseSequencePlaybackSnapshot,
  type SequencePlayback,
  type SequencePlaybackSnapshot,
  type SequencePlaybackSpeed,
  type SequencePlaybackAdapter,
} from '../text-to-sign/sequence-playback.adapter'

import './catalog-motion-player.css'

interface CatalogMotionPlayerProps {
  motions: readonly CatalogMotion[]
  onReadyChange?: (ready: boolean) => void
  onUnavailable?: () => void
  onEnded?: () => void
  playRequested?: boolean
}

interface ActivePlayer {
  controller: AbortController
  playback: SequencePlayback | null
  timer: ReturnType<typeof setTimeout> | null
  busy: boolean
}

type Phase =
  | 'loading'
  | 'ready'
  | 'missing'
  | 'unavailable'
  | 'error'

function playbackErrorMessage(error: unknown): string {
  const detail = error instanceof Error ? error.message : ''
  if (/webgl|graphics context/i.test(detail)) {
    return 'Trình duyệt hiện không thể hiển thị avatar 3D. ' +
      'Hãy kiểm tra hỗ trợ đồ họa WebGL hoặc thử trình duyệt khác.'
  }
  if (/quá lâu/i.test(detail)) {
    return 'Tải chuyển động quá lâu. Vui lòng kiểm tra kết nối rồi thử lại.'
  }
  return 'Không tải hoặc phát được chuyển động. Vui lòng thử lại.'
}

function disposePlayback(playback: SequencePlayback | null): void {
  try {
    playback?.dispose()
  } catch {
    // Tiếp tục cleanup nếu renderer gặp lỗi.
  }
}

function closePlayer(player: ActivePlayer): void {
  if (player.timer !== null) {
    clearTimeout(player.timer)
    player.timer = null
  }

  player.controller.abort()
  disposePlayback(player.playback)
  player.playback = null
}

function regionLabel(region: string): string {
  if (region === 'north') return 'Miền Bắc'
  if (region === 'south') return 'Miền Nam'

  return region || 'Không phân vùng'
}

export function CatalogMotionPlayer({
  motions,
  onReadyChange,
  onUnavailable,
  onEnded,
  playRequested,
}: CatalogMotionPlayerProps) {
  const source = JSON.stringify(motions)
  return (
    <CatalogMotionContent
      key={source}
      source={source}
      onReadyChange={onReadyChange}
      onUnavailable={onUnavailable}
      onEnded={onEnded}
      playRequested={playRequested}
    />
  )
}

function CatalogMotionContent({
  source,
  onReadyChange,
  onUnavailable,
  onEnded,
  playRequested,
}: Omit<CatalogMotionPlayerProps, 'motions'> & { source: string }) {
  // Keep equivalent parent arrays from restarting the renderer.
  const motions = useMemo(() => JSON.parse(source) as CatalogMotion[], [source])
  const containerRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<ActivePlayer | null>(null)

  const regions = Array.from(
    new Set(motions.map((motion) => motion.region)),
  )

  const [region, setRegion] = useState(
    regions.includes('') ? '' : regions[0] || '',
  )
  const [loadPhase, setPhase] = useState<Phase>('loading')
  const configured = getSequencePlaybackAdapter() !== null
  const hasMotion = motions.some(
    motion => motion.region === region || motion.region === '',
  )
  const phase: Phase = !hasMotion
    ? 'missing'
    : !configured ? 'unavailable' : loadPhase
  const [snapshot, setSnapshot] =
    useState<SequencePlaybackSnapshot | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)


  useEffect(() => {
    onReadyChange?.(phase === 'ready')
    if (phase === 'error' || phase === 'missing' || phase === 'unavailable') {
      onUnavailable?.()
    }
  }, [phase, onReadyChange, onUnavailable])

  useEffect(() => {
    if (phase === 'ready' && snapshot?.state === 'ended') onEnded?.()
  }, [phase, snapshot?.state, onEnded])

  useEffect(() => {
    if (phase !== 'ready' || playRequested === undefined) return
    const player = playerRef.current
    const playback = player?.playback
    if (!player || !playback) return
    let active = true
    async function applyPlaybackIntent(activePlayer: ActivePlayer, renderer: SequencePlayback) {
      try {
        if (playRequested) await renderer.play()
        else await renderer.pause()
      } catch {
        if (!active || playerRef.current !== activePlayer) return
        playerRef.current = null
        closePlayer(activePlayer)
        setPhase('error')
        setMessage('Không phát được avatar. Vui lòng thử lại hoặc xem video.')
      }
    }
    void applyPlaybackIntent(player, playback)
    return () => { active = false }
  }, [phase, playRequested])

  useEffect(() => {
    const candidates = motions
      .filter(
        (motion) =>
          motion.region === region ||
          motion.region === '',
      )
      .sort(
        (left, right) =>
          Number(right.region === region) -
          Number(left.region === region),
      )

    const motion = candidates[0]

    if (!motion) {
      return
    }

    const configuredAdapter = getSequencePlaybackAdapter()

    if (!configuredAdapter) {
        return
    }

    const adapter: SequencePlaybackAdapter = configuredAdapter

    const element = containerRef.current

    if (!element) {
      return
    }

    const container: HTMLDivElement = element

    const player: ActivePlayer = {
      controller: new AbortController(),
      playback: null,
      timer: null,
      busy: false,
    }

    playerRef.current = player

    let receivedSnapshot = false

    function isCurrent(): boolean {
      return (
        playerRef.current === player &&
        !player.controller.signal.aborted
      )
    }

    function fail(error: unknown): void {
      if (!isCurrent()) return

      playerRef.current = null
      closePlayer(player)

      setBusy(false)
      setSnapshot(null)
      setPhase('error')
      setMessage(
        playbackErrorMessage(error),
      )
    }

    player.timer = setTimeout(() => {
      fail(new Error('Tải chuyển động quá lâu. Vui lòng thử lại.'))
    }, 30_000)

    async function initialize(): Promise<void> {
      try {
        const playback = await adapter.load(
          container,
          [
            {
              tokenIndex: 0,
              motionIndex: 0,
              motionId: motion.id,
              signId: motion.signId,
              caption: '',
            },
          ],
          {
            signal: player.controller.signal,

            onUpdate(value) {
              if (!isCurrent()) return

              try {
                const next = parseSequencePlaybackSnapshot(
                  value,
                  1,
                )

                receivedSnapshot = true
                setSnapshot(next)
              } catch (error) {
                fail(error)
              }
            },

            onError(error) {
              fail(error)
            },
          },
        )

        if (!isCurrent()) {
          disposePlayback(playback)
          return
        }

        player.playback = playback

        if (!receivedSnapshot) {
          throw new Error(
            'Chưa nhận được trạng thái sẵn sàng của chuyển động.',
          )
        }

        await playback.setSpeed(1)

        if (!isCurrent()) return

        if (player.timer !== null) {
          clearTimeout(player.timer)
          player.timer = null
        }

        setPhase('ready')
      } catch (error) {
        fail(error)
      }
    }

    void initialize()

    return () => {
      if (playerRef.current === player) {
        playerRef.current = null
      }

      closePlayer(player)
    }
  }, [motions, region, attempt])

  async function runCommand(
    command: (playback: SequencePlayback) => Promise<void>,
  ): Promise<void> {
    const player = playerRef.current

    if (
      phase !== 'ready' ||
      !player?.playback ||
      player.controller.signal.aborted ||
      player.busy
    ) {
      return
    }

    player.busy = true
    setBusy(true)

    try {
      await command(player.playback)
    } catch (error) {
      if (playerRef.current !== player) return

      playerRef.current = null
      closePlayer(player)

      setSnapshot(null)
      setPhase('error')
      setMessage(
        playbackErrorMessage(error),
      )
    } finally {
      player.busy = false

      if (
        playerRef.current === player ||
        playerRef.current === null
      ) {
        setBusy(false)
      }
    }
  }

  function togglePlayback(): void {
    if (!snapshot) return

    void runCommand((playback) => {
      if (snapshot.state === 'playing') {
        return playback.pause()
      }

      if (snapshot.state === 'ended') {
        return playback.replay()
      }

      return playback.play()
    })
  }

  function changeSpeed(value: string): void {
    const next = Number(value)

    if (next !== 0.5 && next !== 1 && next !== 1.5) {
      return
    }

    const speed: SequencePlaybackSpeed = next

    void runCommand((playback) => playback.setSpeed(speed))
  }

  const canControl =
    phase === 'ready' &&
    snapshot !== null &&
    !busy

  return (
    <section className="sign-instruction">
      <h3>Chuyển động ký hiệu</h3>

      {regions.length > 1 ? (
        <div className="catalog-motion-region">
          <span>Vùng ký hiệu</span>
          <SelectControl label="Vùng ký hiệu" value={region}
            options={regions.map(value => ({ value, label: regionLabel(value) }))}
            onChange={value => {
              onReadyChange?.(false)
              const player = playerRef.current
              playerRef.current = null
              if (player) closePlayer(player)
              setSnapshot(null)
              setBusy(false)
              setMessage('')
              setPhase('loading')
              setRegion(value)
            }} />
        </div>
      ) : regions.length === 1 ? (
        <p>{regionLabel(regions[0])}</p>
      ) : null}

      <div
        ref={containerRef}
        className="catalog-motion-stage"
        hidden={phase !== 'loading' && phase !== 'ready'}
        aria-label="Khung chuyển động ký hiệu"
        aria-busy={phase === 'loading'}
      />

      {phase === 'loading' && (
        <p role="status">Đang chuẩn bị chuyển động…</p>
      )}

      {phase === 'missing' && (
        <p role="status">
          Ký hiệu này chưa có chuyển động cho vùng đã chọn.
        </p>
      )}

      {phase === 'unavailable' && (
        <p role="status">
          Trình phát chuyển động chưa được cấu hình.
        </p>
      )}

      {phase === 'error' && (
        <div>
          <p role="alert">{message}</p>

          <button
            className="catalog-button"
            type="button"
            onClick={() => {
              setSnapshot(null)
              setBusy(false)
              setMessage('')
              setPhase('loading')
              setAttempt((value) => value + 1)
            }}
          >
            Thử lại
          </button>
        </div>
      )}

      {phase === 'ready' && playRequested === undefined && (
        <div className="catalog-motion-controls">
          <button
            className="catalog-motion-icon-button"
            type="button"
            aria-label={snapshot?.state === 'playing' ? 'Tạm dừng chuyển động' : 'Phát chuyển động'}
            title={snapshot?.state === 'playing' ? 'Tạm dừng' : 'Phát'}
            disabled={!canControl}
            onClick={togglePlayback}
          >
            {snapshot?.state === 'playing'
              ? <Pause size={22} fill="currentColor" aria-hidden="true" />
              : <Play size={22} fill="currentColor" aria-hidden="true" />}
          </button>

          <button
            className="catalog-motion-icon-button"
            type="button"
            aria-label="Phát lại chuyển động"
            title="Phát lại"
            disabled={!canControl}
            onClick={() =>
              void runCommand((playback) => playback.replay())
            }
          >
            <RotateCcw size={21} aria-hidden="true" />
          </button>

          <div className="catalog-motion-speed">
            <span>Tốc độ</span>
            <SelectControl label="Tốc độ chuyển động" value={String(snapshot?.speed ?? 1)} disabled={!canControl}
              options={[{ value: '0.5', label: '0.5×' }, { value: '1', label: '1×' }, { value: '1.5', label: '1.5×' }]} onChange={changeSpeed} />
          </div>
        </div>
      )}
    </section>
  )
}
