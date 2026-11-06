import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { emptyTextFlow, type PreparedTextSequence } from '../flow-context'
import { resolveTextToSign } from '../text-to-sign.service'
import { loadSequenceMedia } from '../sequence-media.service'
import { getSequencePlaybackAdapter } from '../sequence-playback.adapter'
import { buildPreparedAvatarClips } from '../avatar-clips'

// Shared only while this authenticated flow is mounted. No draft in browser storage or URL.
export function TextToSignFlowLayout() {
  const parent = useOutletContext<{ active?: boolean } | undefined>()
  const { state } = useLocation()
  const [draft, setDraft] = useState(() => {
    const initial = emptyTextFlow()
    if (state && typeof state.text === 'string') initial.text = state.text.slice(0, 200)
    return initial
  })
  const pending = useRef<{ text: string; controller: AbortController; promise: Promise<PreparedTextSequence> } | null>(null)
  const active = parent?.active !== false
  const prepareSequence = useCallback((text: string, force = false) => {
    if (!force && pending.current?.text === text && !pending.current.controller.signal.aborted) return pending.current.promise
    pending.current?.controller.abort()
    const controller = new AbortController()
    const promise = (async () => {
      const result = await resolveTextToSign(text, controller.signal)
      const steps = await loadSequenceMedia(result, controller.signal)
      controller.signal.throwIfAborted()
      const clips = buildPreparedAvatarClips(steps)
      if (clips.length) {
        // This shares validated resources with the mounted player; failures retain the video fallback.
        void getSequencePlaybackAdapter()?.preload?.(clips, controller.signal).catch(() => {})
      }
      return { result, steps }
    })()
    pending.current = { text, controller, promise }
    return promise
  }, [])
  const source = draft.translation ? draft.gloss.trim() || draft.text.trim() : ''
  useEffect(() => {
    if (!source || source.length > 200 || !active) return
    const timer = window.setTimeout(() => { void prepareSequence(source).catch(() => {}) }, 250)
    return () => {
      window.clearTimeout(timer)
      pending.current?.controller.abort()
    }
  }, [source, active, prepareSequence])
  useEffect(() => () => { pending.current?.controller.abort() }, [])
  return <Outlet context={{ draft, setDraft, active, prepareSequence }} />
}
