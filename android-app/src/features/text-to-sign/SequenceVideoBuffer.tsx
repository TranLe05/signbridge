import { useEffect, useRef, useState } from 'react'
import type { SequencePlaybackSpeed } from './sequence-playback.adapter'

interface VideoItem { url: string; label: string }
interface Events { onEnded: () => void; onError: () => void; onReady: (ready: boolean) => void }
interface BufferProps extends Events {
  items: readonly (VideoItem | null)[]
  index: number
  revision: number
  playing: boolean
  visible: boolean
  speed?: SequencePlaybackSpeed
}

/** Two persistent decoders: the next video is already loaded when it becomes current. */
export function SequenceVideoBuffer({ items, index, revision, playing, visible, speed = 1, ...events }: BufferProps) {
  return <div className="sequence-video-buffer" hidden={!visible}>
    {[0, 1].map(slot => {
      const assigned = index % 2 === slot ? index : index + 1
      return <PreparedVideo key={slot} item={items[assigned] ?? null} clipIndex={assigned} revision={revision}
        active={assigned === index && visible} playing={playing} speed={speed} {...events} />
    })}
  </div>
}

function PreparedVideo({ item, clipIndex, revision, active, playing, speed, onEnded, onError, onReady }: Events & {
  item: VideoItem | null; clipIndex: number; revision: number; active: boolean; playing: boolean; speed: SequencePlaybackSpeed
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [attempt, setAttempt] = useState(0)
  const identity = `${clipIndex}:${item?.url ?? ''}:${attempt}`
  const [status, setStatus] = useState<{ identity: string; ready: boolean; error: boolean }>({ identity: '', ready: false, error: false })
  const [waitingFor, setWaitingFor] = useState<string | null>(null)
  const waiting = waitingFor === identity
  const ready = status.identity === identity && status.ready
  const error = status.identity === identity && status.error
  const endedRef = useRef(false)
  const url = item?.url

  useEffect(() => {
    const video = ref.current
    if (!video) return
    video.pause()
    if (!url) { video.removeAttribute('src'); video.load(); return }
    endedRef.current = false
    // Repeated words may reuse an identical URL: rewind while retaining its decoded buffer.
    if (video.readyState >= 2 && video.currentSrc === new URL(url, document.baseURI).href) {
      video.currentTime = 0
      setStatus({ identity, ready: true, error: false })
    } else setStatus({ identity, ready: false, error: false })
  }, [identity, url])

  useEffect(() => {
    if (!active) return
    onReady(ready && !error)
    if (error) onError()
  }, [active, ready, error, onReady, onError])

  useEffect(() => {
    if (!active || !url || error || (ready && !waiting)) return
    const timer = window.setTimeout(() => { setStatus({ identity, ready: false, error: true }) }, 20_000)
    return () => window.clearTimeout(timer)
  }, [active, url, error, ready, waiting, identity])

  useEffect(() => {
    const video = ref.current
    if (!video) return
    // Manual replay/previous/next must restart the requested word, even when URL is unchanged.
    video.pause()
    endedRef.current = false
    if (video.readyState >= 2) video.currentTime = 0
  }, [revision])

  useEffect(() => {
    const video = ref.current
    if (video) video.playbackRate = speed
  }, [speed])

  useEffect(() => {
    const video = ref.current
    if (!video) return
    let valid = true
    if (active && playing && ready && !error) void video.play().catch(() => {
      if (valid) setStatus({ identity, ready: false, error: true })
    })
    else video.pause()
    return () => { valid = false; video.pause() }
  }, [active, playing, ready, error, identity, revision])

  useEffect(() => {
    const video = ref.current
    return () => {
      if (!video) return
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
  }, [])

  function markReady() { setStatus({ identity, ready: true, error: false }); setWaitingFor(null) }
  return <div className="sequence-video-slot" data-active={active && !!item} aria-hidden={!active || !item}>
    <video ref={ref} src={url} muted playsInline preload="auto" tabIndex={-1}
      aria-label={active ? `Video ký hiệu ${item?.label ?? ''}` : undefined}
      onCanPlay={markReady} onLoadedData={event => { if (event.currentTarget.readyState >= 2) markReady() }}
      onPlaying={() => setWaitingFor(null)} onWaiting={() => { if (active) setWaitingFor(identity) }}
      onEnded={() => { if (active && playing && !endedRef.current) { endedRef.current = true; onEnded() } }}
      onError={() => setStatus({ identity, ready: false, error: true })} />
    {active && !error && (!ready || waiting) && <p className="sequence-video-status" role="status">{ready ? 'Đang chờ dữ liệu video…' : 'Đang tải video…'}</p>}
    {active && error && <p className="sequence-video-status" role="alert">Không phát được video. <button type="button" className="composition-link" onClick={() => {
      setAttempt(value => value + 1)
      // Explicit retry only: ask the browser to retry the current source.
      ref.current?.load()
    }}>Thử lại video</button> hoặc chuyển sang từ tiếp theo.</p>}
  </div>
}
