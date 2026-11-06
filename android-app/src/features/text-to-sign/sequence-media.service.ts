import { getSignDetail } from '../dictionary/catalog.service'
import { findCatalogVideo, loadCatalogVideos, type CatalogVideo } from '../dictionary/catalog-video.service'
import type { CatalogMotion, CatalogSignDetail } from '../dictionary/catalog.type'
import type { TextToSignResult } from './text-to-sign.service'

export interface SequenceMediaStep {
  token: string
  signId: string | null
  motions: CatalogMotion[]
  video: CatalogVideo | null
  issue: 'unknown' | 'unavailable' | 'load' | null
}

export function assembleSequenceMedia(
  result: TextToSignResult,
  details: ReadonlyMap<string, CatalogSignDetail>,
  videos: readonly CatalogVideo[],
): SequenceMediaStep[] {
  return result.sequence.map(token => {
    const base = { token: token.signName ?? token.token, signId: token.signId, motions: [], video: null }
    if (!token.signId) return { ...base, issue: 'unknown' }
    const sign = details.get(token.signId)
    if (!sign || sign.id !== token.signId) return { ...base, issue: 'load' }
    const motions = sign.motions.filter(motion => motion.signId === sign.id &&
      (motion.region === sign.region || motion.region === '') &&
      (!token.motionIds.length || token.motionIds.includes(motion.id)))
    let video: CatalogVideo | null = null
    try { video = findCatalogVideo(videos, sign.id, sign.key, sign.region) }
    catch { /* A mismatched registry must never supply another sign's video. */ }
    return { ...base, motions, video, issue: motions.length || video ? null : 'unavailable' }
  })
}

export async function loadSequenceMedia(result: TextToSignResult, signal: AbortSignal): Promise<SequenceMediaStep[]> {
  signal.throwIfAborted()
  const ids = [...new Set(result.sequence.flatMap(token => token.signId ? [token.signId] : []))]
  const details = new Map<string, CatalogSignDetail>()
  let cursor = 0
  // Bound concurrent catalog reads; one request for each distinct sign.
  const workers = Array.from({ length: Math.min(4, ids.length) }, async () => {
    while (cursor < ids.length) {
      signal.throwIfAborted()
      const id = ids[cursor++]
      try { details.set(id, await getSignDetail(id, signal)) }
      catch (error) { if (signal.aborted) throw error }
    }
  })
  const [videos] = await Promise.all([
    loadCatalogVideos(signal).catch(error => { if (signal.aborted) throw error; return [] }),
    Promise.all(workers),
  ])
  signal.throwIfAborted()
  return assembleSequenceMedia(result, details, videos)
}
