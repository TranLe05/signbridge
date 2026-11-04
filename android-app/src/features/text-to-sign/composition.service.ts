import { translateWithHistory } from './translation.api'
import { resolveTextToSign } from './text-to-sign.service'

/** A missing sentence rule must not block existing Dictionary words. */
export async function composeText(text: string, signal: AbortSignal) {
  const translation = await translateWithHistory(text, signal)
  signal.throwIfAborted()
  const lookup = translation.gloss?.trim() || text
  const result = await resolveTextToSign(lookup, signal)
  signal.throwIfAborted()
  return { result, historyId: translation.id, mode: translation.gloss ? 'sample' as const : 'words' as const }
}
