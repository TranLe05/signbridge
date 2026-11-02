import { useEffect, useMemo, useRef, useState } from 'react'
import { buildPreparedAvatarClips } from './avatar-clips'
import type { SequenceMediaStep } from './sequence-media.service'
import { getSequencePlaybackAdapter, parseSequencePlaybackSnapshot, type SequencePlayback, type SequencePlaybackSpeed, type SequencePlaybackSnapshot } from './sequence-playback.adapter'
import '../motion/catalog-motion-player.css'

interface Props {
  steps: readonly SequenceMediaStep[]
  index: number
  revision: number
  playing: boolean
  speed: SequencePlaybackSpeed
  visible: boolean
  onReady: (ready: boolean) => void
  onEnded: () => void
  onUnavailable: (message: string) => void
}

/** A single canvas and avatar own every prepared motion in this playlist. */
export function PreparedSequenceAvatar(props: Props) {
  const { visible, playing, speed, revision, index, onReady, onUnavailable } = props
  const source = JSON.stringify(buildPreparedAvatarClips(props.steps))
  const clips = useMemo(() => JSON.parse(source) as ReturnType<typeof buildPreparedAvatarClips>, [source])
  const container = useRef<HTMLDivElement>(null)
  const player = useRef<SequencePlayback | null>(null)
  const intent = useRef(props)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [message, setMessage] = useState('')
  const lastSelection = useRef('')
  const snapshot = useRef<SequencePlaybackSnapshot | null>(null)
  const command = useRef(0)
  const commands = useRef<Promise<void>>(Promise.resolve())
  useEffect(() => { intent.current = props })
  const currentClip = clips.findIndex(clip => clip.tokenIndex === index)

  useEffect(() => {
    const adapter = getSequencePlaybackAdapter()
    const element = container.current
    if (!clips.length || !element) return
    const controller = new AbortController()
    let loaded: SequencePlayback | null = null
    let finished = ''
    let snapshotReceived = false
    let failed = false
    const fail = (error: unknown) => {
      if (controller.signal.aborted || failed) return
      failed = true
      window.clearTimeout(timeout)
      loaded?.dispose(); loaded = null; player.current = null
      setPhase('error')
      controller.abort()
      setMessage(error instanceof Error ? error.message : 'Chưa chuẩn bị được avatar.')
    }
    const timeout = window.setTimeout(() => { fail(new Error('Chuẩn bị avatar quá lâu. Vui lòng thử lại.')); controller.abort() }, 60_000)
    if (!adapter) { window.clearTimeout(timeout); fail(new Error('Trình phát avatar chưa sẵn sàng.')); return }
    void adapter.load(element, clips, {
      signal: controller.signal,
      stopAfterClip: true,
      onUpdate(value) {
        if (controller.signal.aborted) return
        try {
          const next = parseSequencePlaybackSnapshot(value, clips.length, { stopAfterClip: true })
          snapshot.current = next
          snapshotReceived = true
          const active = intent.current
          const expected = clips.findIndex(clip => clip.tokenIndex === active.index)
          if (next.state !== 'ended') finished = ''
          const endKey = `${active.index}:${active.revision}`
          if (next.state === 'ended' && active.visible && active.playing && next.clipIndex === expected && finished !== endKey) {
            finished = endKey
            active.onEnded()
          }
        } catch (error) { fail(error) }
      },
      onError: fail,
    }).then(playback => {
      if (controller.signal.aborted || failed) { playback.dispose(); return }
      loaded = playback; player.current = playback
      if (!snapshotReceived) throw new Error('Avatar chưa trả về trạng thái sẵn sàng.')
      window.clearTimeout(timeout)
      lastSelection.current = ''
      setPhase('ready')
    }).catch(fail)
    return () => {
      controller.abort(); window.clearTimeout(timeout)
      loaded?.dispose()
      if (player.current === loaded) player.current = null
    }
  }, [clips, attempt])

  useEffect(() => {
    onReady(phase === 'ready')
    if (phase === 'error') onUnavailable(message)
  }, [phase, message, onReady, onUnavailable])

  useEffect(() => {
    const playback = player.current
    if (phase !== 'ready' || !playback) return
    const version = ++command.current
    const selection = `${currentClip}:${revision}`
    commands.current = commands.current.catch(() => {}).then(async () => {
      if (version !== command.current || player.current !== playback) return
      if (!visible || currentClip < 0) { await playback.pause(); return }
      if (lastSelection.current !== selection) {
        await playback.seekClip(currentClip)
        lastSelection.current = selection
      }
      if (version !== command.current || player.current !== playback) return
      await playback.setSpeed(speed)
      if (version !== command.current || player.current !== playback) return
      // A speed/pause command may synchronize an already finished clip; do not replay it implicitly.
      if (snapshot.current?.state === 'ended') return
      if (playing) await playback.play()
      else await playback.pause()
    }).catch(error => {
      if (version !== command.current || player.current !== playback) return
      playback.dispose(); player.current = null
      setMessage(error instanceof Error ? error.message : 'Không phát được avatar.')
      setPhase('error')
    })
  }, [phase, currentClip, revision, visible, playing, speed])

  return <div className="prepared-avatar" hidden={!visible}>
    <div ref={container} className="catalog-motion-stage" aria-label="Avatar phát chuỗi ký hiệu" aria-busy={phase === 'loading'} />
    {phase === 'loading' && <p role="status" className="composition-note">Đang chuẩn bị avatar và các ký hiệu trong chuỗi…</p>}
    {phase === 'error' && <p role="alert" className="composition-note">{message} <button type="button" className="composition-link" onClick={() => { setPhase('loading'); setAttempt(value => value + 1) }}>Thử lại avatar</button></p>}
  </div>
}
