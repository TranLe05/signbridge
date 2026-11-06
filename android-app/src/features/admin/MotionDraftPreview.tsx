import { useEffect, useRef, useState } from 'react'
import { createRetargetingSequenceAdapter } from '../motion/retargeting-sequence.adapter'
import type { SequencePlayback } from '../text-to-sign/sequence-playback.adapter'
import { previewMotionJob } from './admin.api'
export function MotionDraftPreview({ jobId, onViewed }: { jobId: string; onViewed: (value: boolean) => void }) {
  const container = useRef<HTMLDivElement>(null)
  const player = useRef<SequencePlayback | null>(null)
  const [state, setState] = useState('Đang tải motion xem thử…')
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      const data = await previewMotionJob(jobId, controller.signal)
      if (!container.current || controller.signal.aborted) return
      const adapter = createRetargetingSequenceAdapter({ avatarUrl: `${import.meta.env.BASE_URL}motion/retargeting/harry.glb`, resolvePoseUrl: async () => data.poseUrl })
      const playback = await adapter.load(container.current, [{ tokenIndex: 0, motionIndex: 0, motionId: jobId, signId: data.signId, caption: data.meaning }], { signal: controller.signal, onUpdate: snapshot => { if (!controller.signal.aborted && snapshot.state === 'ended') onViewed(true); if (!controller.signal.aborted) setState(snapshot.state === 'ended' ? 'Đã phát hết bản xem thử.' : 'Bản xem thử, chưa phải xác nhận chất lượng ký hiệu.') }, onError: () => { if (!controller.signal.aborted) setError('Không phát được motion xem thử.') } })
      if (controller.signal.aborted) { playback.dispose(); return }
      player.current = playback; setReady(true)
    })().catch(() => { if (!controller.signal.aborted) setError('Không tải được motion. Hãy đóng và mở lại để lấy URL mới.') })
    return () => { onViewed(false); controller.abort(); player.current?.dispose(); player.current = null }
  }, [jobId, onViewed])
  async function play(action: 'replay' | 'pause') {
    try { await player.current?.[action]() } catch { setError('Không điều khiển được trình phát.') }
  }
  return <section><div className="admin-motion-preview" ref={container} /><p role="status">{state}</p>{error && <p role="alert">{error}</p>}<div className="composition-actions"><button className="catalog-button" disabled={!ready} onClick={() => void play('replay')}>Phát bản xem thử</button><button className="catalog-button" disabled={!ready} onClick={() => void play('pause')}>Dừng</button></div></section>
}
