import { SelectControl } from '../../../components/forms/SelectControl'
import { useEffect, useRef, useState } from 'react'

import type { CatalogMotion } from '../catalog.type'
import {
  loadMotion,
  type MotionDriver,
  type MotionLoadResult,
  type MotionPlayback,
  type MotionSpeed,
} from '../motion.adapter'

interface MotionPreviewProps {
  motions: CatalogMotion[]
  createDriver?: (container: HTMLDivElement) => MotionDriver
  onReadyChange?: (ready: boolean) => void
}

type PreviewState = MotionLoadResult | { status: 'loading' }

function regionLabel(region: string) {
  if (region === 'north') return 'Miền Bắc'
  if (region === 'south') return 'Miền Nam'

  return region || 'Không phân vùng'
}

export function MotionPreview({
  motions,
  createDriver,
  onReadyChange,
}: MotionPreviewProps) {
  const regions = Array.from(
    new Set(motions.map((motion) => motion.region)),
  )

  const [region, setRegion] = useState(
    regions.includes('') ? '' : regions[0] || '',
  )

  return (
    <section className="sign-instruction">
      <h3>Chuyển động ký hiệu</h3>

      {regions.length > 1 ? (
        <div className="select-field">
          <span>Vùng ký hiệu</span>
          <SelectControl label="Vùng ký hiệu" value={region}
            options={regions.map(value => ({ value, label: regionLabel(value) }))}
            onChange={value => { onReadyChange?.(false); setRegion(value) }} />
        </div>
      ) : regions.length === 1 ? (
        <p>{regionLabel(regions[0])}</p>
      ) : null}

      <MotionStage
        key={JSON.stringify([region, motions])}
        motions={motions}
        region={region}
        createDriver={createDriver}
        onReadyChange={onReadyChange}
      />
    </section>
  )
}

interface MotionStageProps extends MotionPreviewProps {
  region: string
}

function MotionStage({
  motions,
  region,
  createDriver,
  onReadyChange,
}: MotionStageProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const playbackRef = useRef<MotionPlayback | null>(null)

  const [state, setState] = useState<PreviewState>({
    status: 'loading',
  })
  const [attempt, setAttempt] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [speed, setSpeed] = useState<MotionSpeed>(1)

  function releasePlayback() {
    const playback = playbackRef.current
    playbackRef.current = null

    try {
      playback?.dispose()
    } catch {
      // Không để lỗi giải phóng player làm hỏng màn hình.
    }
  }


  useEffect(() => {
    onReadyChange?.(state.status === 'available')
  }, [state.status, onReadyChange])

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function prepareMotion() {
      try {
        const container = containerRef.current
        const driver =
          container && createDriver
            ? createDriver(container)
            : undefined

        const result = await loadMotion(motions, {
          region,
          signal: controller.signal,
          driver,
        })

        if (!active) {
          if (result.status === 'available') {
            result.playback.dispose()
          }

          return
        }

        if (result.status === 'available') {
          playbackRef.current = result.playback
          result.playback.setSpeed(1)
        }

        setState(result)
      } catch {
        if (!active) return

        releasePlayback()

        setState({
          status: 'failed',
          message: 'Không tải được chuyển động. Vui lòng thử lại.',
        })
      }
    }

    void prepareMotion()

    return () => {
      active = false
      controller.abort()
      releasePlayback()
    }
  }, [motions, region, createDriver, attempt])


  function control(action: (playback: MotionPlayback) => void) {
    const playback = playbackRef.current

    if (!playback) return

    try {
      action(playback)
    } catch {
      releasePlayback()
      setIsPlaying(false)

      setState({
        status: 'failed',
        message: 'Không thể phát chuyển động. Vui lòng thử lại.',
      })
    }
  }

  return (
    <div aria-busy={state.status === 'loading'}>
      <div
        ref={containerRef}
        hidden={
          state.status !== 'loading' &&
          state.status !== 'available'
        }
        style={{
          minHeight: state.status === 'available' ? 220 : undefined,
        }}
        aria-label="Khung chuyển động ký hiệu"
      />

      {state.status === 'loading' && (
        <p role="status">Đang chuẩn bị chuyển động…</p>
      )}

      {state.status === 'missing' && (
        <p role="status">{state.message}</p>
      )}

      {state.status === 'unavailable' && (
        <p role="status">{state.message}</p>
      )}

      {state.status === 'failed' && (
        <>
          <p role="alert">{state.message}</p>

          <button
            className="catalog-button"
            type="button"
            onClick={() => {
              setState({ status: 'loading' })
              setIsPlaying(false)
              setSpeed(1)
              setAttempt((current) => current + 1)
            }}
          >
            Thử lại
          </button>
        </>
      )}

      {state.status === 'available' && (
        <div className="catalog-pagination">
          <button
            className="catalog-button"
            type="button"
            onClick={() =>
              control((playback) => {
                if (isPlaying) {
                  playback.pause()
                } else {
                  playback.play()
                }

                setIsPlaying(!isPlaying)
              })
            }
          >
            {isPlaying ? 'Tạm dừng' : 'Phát'}
          </button>

          <button
            className="catalog-button"
            type="button"
            onClick={() =>
              control((playback) => {
                playback.replay()
                setIsPlaying(true)
              })
            }
          >
            Phát lại
          </button>

          <div className="select-field">
            <span>Tốc độ</span>
            <SelectControl label="Tốc độ chuyển động" value={String(speed)} options={[{ value: '0.5', label: '0.5×' }, { value: '1', label: '1×' }, { value: '1.5', label: '1.5×' }]}
              onChange={next => {
                const value = Number(next)
                if (value !== 0.5 && value !== 1 && value !== 1.5) return
                control(playback => { playback.setSpeed(value); setSpeed(value) })
              }} />
          </div>
        </div>
      )}
    </div>
  )
}
