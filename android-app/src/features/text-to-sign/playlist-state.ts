import type { SequenceMediaStep } from './sequence-media.service'
export type RendererKind = 'avatar' | 'video'
export interface PlaylistState {
  index: number; preferred: RendererKind; playing: boolean; ended: boolean; revision: number
  avatarAttempt: number; avatarPhase: 'loading' | 'ready' | 'error'; avatarError: string
  videoReady: boolean; videoFailed: boolean
}
export const initialPlaylistState = (): PlaylistState => ({ index: 0, preferred: 'avatar', playing: false, ended: false, revision: 0, avatarAttempt: 0, avatarPhase: 'loading', avatarError: '', videoReady: false, videoFailed: false })
export interface PlaybackOwner { renderer: RendererKind; index: number; revision: number }
export type PlaylistAction =
  | { type: 'move'; index: number }
  | { type: 'switch'; renderer: RendererKind }
  | { type: 'toggle' }
  | { type: 'ended'; owner: PlaybackOwner }
  | { type: 'video-ready'; owner: PlaybackOwner; ready: boolean }
  | { type: 'video-error'; owner: PlaybackOwner }
  | { type: 'avatar-ready'; ready: boolean; attempt: number }
  | { type: 'avatar-error'; message: string; attempt: number }
export function activeRenderer(state: PlaylistState, steps: readonly SequenceMediaStep[], index = state.index): RendererKind {
  const step = steps[index]
  return step?.video && (state.preferred === 'video' || !step.motions.length) ? 'video' : 'avatar'
}
function owns(state: PlaylistState, steps: readonly SequenceMediaStep[], owner: PlaybackOwner) {
  return owner.index === state.index && owner.revision === state.revision && owner.renderer === activeRenderer(state, steps)
}
export function canStartPlaylist(state: PlaylistState, steps: readonly SequenceMediaStep[]): boolean {
  if (!steps.length) return false
  return activeRenderer(state, steps, state.ended ? 0 : state.index) === 'avatar'
    ? state.avatarPhase === 'ready' : state.ended || (state.videoReady && !state.videoFailed)
}
export function reducePlaylist(state: PlaylistState, action: PlaylistAction, steps: readonly SequenceMediaStep[]): PlaylistState {
  switch (action.type) {
    case 'move':
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= steps.length || action.index === state.index) return state
      return { ...state, index: action.index, revision: state.revision + 1, ended: false, videoReady: false, videoFailed: false }
    case 'switch': {
      const step = steps[state.index]
      if (!step || (action.renderer === 'avatar' ? !step.motions.length : !step.video)) return state
      if (action.renderer === activeRenderer(state, steps) && !(action.renderer === 'avatar' && state.avatarPhase === 'error')) return state
      const retry = action.renderer === 'avatar' && state.avatarPhase === 'error'
      return { ...state, preferred: action.renderer, playing: false, ended: false, revision: state.revision + 1, videoReady: false, videoFailed: false,
        avatarAttempt: state.avatarAttempt + Number(retry), avatarPhase: retry ? 'loading' : state.avatarPhase, avatarError: retry ? '' : state.avatarError }
    }
    case 'toggle':
      if (state.playing) return { ...state, playing: false }
      if (!canStartPlaylist(state, steps)) return state
      return state.ended ? { ...state, index: 0, revision: state.revision + 1, ended: false, playing: true, videoReady: false, videoFailed: false } : { ...state, playing: true }
    case 'ended':
      if (!state.playing || !owns(state, steps, action.owner)) return state
      return state.index + 1 < steps.length ? { ...state, index: state.index + 1, revision: state.revision + 1, videoReady: false, videoFailed: false } : { ...state, playing: false, ended: true }
    case 'video-ready':
      return owns(state, steps, action.owner) ? { ...state, videoReady: action.ready, videoFailed: action.ready ? false : state.videoFailed } : state
    case 'video-error':
      return owns(state, steps, action.owner) ? { ...state, playing: false, videoFailed: true } : state
    case 'avatar-ready':
      if (action.attempt !== state.avatarAttempt) return state
      return { ...state, avatarPhase: action.ready ? 'ready' : state.avatarPhase === 'error' ? 'error' : 'loading', avatarError: action.ready ? '' : state.avatarError }
    case 'avatar-error':
      if (action.attempt !== state.avatarAttempt) return state
      return { ...state, avatarPhase: 'error', avatarError: action.message, playing: activeRenderer(state, steps) === 'avatar' ? false : state.playing }
  }
}
