import { useOutletContext } from 'react-router-dom'
import type { Dispatch, SetStateAction } from 'react'
import type { TextToSignResult } from './text-to-sign.service'
import type { SequenceMediaStep } from './sequence-media.service'
import type { TranslationEntry } from './translation.api'

export interface TextFlowDraft {
  text: string
  gloss: string
  translation: TranslationEntry | null
  converted: boolean
  edited: boolean
}
export const emptyTextFlow = (): TextFlowDraft => ({ text: '', gloss: '', translation: null, converted: false, edited: false })
export interface PreparedTextSequence { result: TextToSignResult; steps: SequenceMediaStep[] }
export interface TextFlowContext { prepareSequence: (text: string, force?: boolean) => Promise<PreparedTextSequence>; active: boolean; draft: TextFlowDraft; setDraft: Dispatch<SetStateAction<TextFlowDraft>> }
export const useTextFlow = () => useOutletContext<TextFlowContext>()
