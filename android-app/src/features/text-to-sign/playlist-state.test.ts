import { describe, expect, it } from 'vitest'
import { activeRenderer, canStartPlaylist, initialPlaylistState, reducePlaylist, type PlaylistState, type PlaylistAction } from './playlist-state'
import type { SequenceMediaStep } from './sequence-media.service'
const steps = ['a', 'b', 'c'].map(id => ({ token: id, signId: id, motions: [{ id: 'm-' + id, signId: id, region: 'south' }], video: { videoUrl: id } })) as SequenceMediaStep[]
const reduce = (state: PlaylistState, action: PlaylistAction) => reducePlaylist(state, action, steps)
const ready = () => reduce(initialPlaylistState(), { type: 'avatar-ready', ready: true, attempt: 0 })
const owner = (state: PlaylistState, renderer: 'avatar' | 'video' = activeRenderer(state, steps)) => ({ renderer, index: state.index, revision: state.revision })
describe('one active renderer owns playlist navigation', () => {
  it('pauses and restarts the selected word when switching video/avatar during playback', () => {
    let state = reduce(ready(), { type: 'toggle' })
    expect(state.playing).toBe(true)
    state = reduce(state, { type: 'switch', renderer: 'video' })
    expect(state).toMatchObject({ playing: false, preferred: 'video', index: 0, revision: 1 })
    state = reduce(state, { type: 'switch', renderer: 'avatar' })
    expect(state).toMatchObject({ playing: false, preferred: 'avatar', revision: 2 })
    expect(canStartPlaylist(state, steps)).toBe(true)
  })
  it('ignores ended from a hidden renderer and stale callbacks captured before a switch', () => {
    let state = reduce(ready(), { type: 'toggle' })
    const old = owner(state)
    state = reduce(state, { type: 'switch', renderer: 'video' })
    state = reduce(state, { type: 'video-ready', owner: owner(state), ready: true })
    state = reduce(state, { type: 'toggle' })
    expect(reduce(state, { type: 'ended', owner: old })).toBe(state)
    expect(reduce(state, { type: 'ended', owner: owner(state, 'avatar') })).toBe(state)
  })
  it('advances exactly once when ended fires twice for the same word', () => {
    const state = reduce(ready(), { type: 'toggle' }), event: PlaylistAction = { type: 'ended', owner: owner(state) }
    const next = reduce(state, event)
    expect(next.index).toBe(1); expect(reduce(next, event)).toBe(next)
  })
  it('ignores old video failures/ready events after changing the selected word', () => {
    const state = reduce(ready(), { type: 'switch', renderer: 'video' }), previous = owner(state)
    const next = reduce(state, { type: 'move', index: 1 })
    expect(reduce(next, { type: 'video-error', owner: previous })).toBe(next)
    expect(reduce(next, { type: 'video-ready', owner: previous, ready: true })).toBe(next)
  })
  it('shows avatar errors and pauses without automatically changing modes', () => {
    const state = reduce(reduce(ready(), { type: 'toggle' }), { type: 'avatar-error', message: 'WebGL failed', attempt: 0 })
    expect(state).toMatchObject({ preferred: 'avatar', playing: false, avatarPhase: 'error', avatarError: 'WebGL failed' })
    expect(canStartPlaylist(state, steps)).toBe(false)
  })
  it('returns from video to a failed avatar by creating a new explicit attempt', () => {
    let state = reduce(ready(), { type: 'avatar-error', message: 'failed', attempt: 0 })
    state = reduce(state, { type: 'switch', renderer: 'video' })
    state = reduce(state, { type: 'switch', renderer: 'avatar' })
    expect(state).toMatchObject({ avatarAttempt: 1, avatarPhase: 'loading', avatarError: '', preferred: 'avatar', playing: false })
    expect(reduce(state, { type: 'avatar-error', message: 'old failure', attempt: 0 })).toBe(state)
    state = reduce(state, { type: 'avatar-ready', ready: true, attempt: 1 })
    expect(canStartPlaylist(state, steps)).toBe(true)
  })
  it('does not stop a playing video because a hidden avatar fails', () => {
    let state = reduce(ready(), { type: 'switch', renderer: 'video' })
    state = reduce(state, { type: 'video-ready', ready: true, owner: owner(state) }); state = reduce(state, { type: 'toggle' })
    expect(reduce(state, { type: 'avatar-error', message: 'hidden renderer', attempt: 0 })).toMatchObject({ playing: true, preferred: 'video', avatarPhase: 'error' })
  })
  it('respects availability without changing the user preference for subsequent words', () => {
    const mixed = [{ ...steps[0], motions: [] }, steps[1]]
    const state = ready()
    expect(activeRenderer(state, mixed)).toBe('video')
    expect(activeRenderer({ ...state, index: 1 }, mixed)).toBe('avatar')
    expect(reducePlaylist(state, { type: 'switch', renderer: 'avatar' }, mixed)).toBe(state)
  })
  it('preserves all occurrences and replays from the first word in the chosen mode', () => {
    let state = reduce(ready(), { type: 'toggle' })
    for (let i = 0; i < 3; i++) state = reduce(state, { type: 'ended', owner: owner(state) })
    expect(state).toMatchObject({ index: 2, ended: true, playing: false })
    state = reduce(state, { type: 'toggle' })
    expect(state).toMatchObject({ index: 0, playing: true, ended: false })
  })
  it('ignores boundary navigation and disallows playing before media readiness', () => {
    const state = initialPlaylistState()
    expect(reduce(state, { type: 'toggle' })).toBe(state)
    expect(reduce(state, { type: 'move', index: -1 })).toBe(state)
    expect(reduce(state, { type: 'move', index: 3 })).toBe(state)
  })
})
