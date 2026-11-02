import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRetargetingSequenceAdapter } from './retargeting-sequence.adapter'
import { loadPoseData } from './motion.pose'
import { parseSequencePlaybackSnapshot, type SequencePlaybackSnapshot } from '../text-to-sign/sequence-playback.adapter'
const mock = vi.hoisted(() => ({ constructed: 0, disposed: 0, parsed: 0, now: 0, raf: null as ((time: number) => void) | null }))
vi.mock('./motion.pose', () => ({ loadPoseData: vi.fn(async (url: string) => ({ word: url, fps: 2, video_width: 100, video_height: 100, frames: [{ id: url + ':0' }, { id: url + ':1' }] })) }))
vi.mock('three', () => {
  class Node { traverse() {} removeFromParent() {} add() {} }
  class Vector3 { x: number; y: number; z: number; constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z } }
  class Camera { fov = 35; aspect = 1; position = { set() {} }; lookAt() {} updateProjectionMatrix() {} }
  return { Object3D: Node, Scene: Node, Color: class {}, HemisphereLight: Node, DirectionalLight: class { position = { set() {} } }, Mesh: class {}, SkinnedMesh: class {}, Texture: class {}, Vector3,
    Box3: class { min = { x: 0, y: 0, z: 0 }; max = { x: 1, y: 2, z: 1 }; setFromObject() { return this }; getSize() { return { x: 1, y: 2, z: 1 } } },
    PerspectiveCamera: Camera, MathUtils: { degToRad: (degrees: number) => degrees * Math.PI / 180 },
    WebGLRenderer: class { domElement = { className: '', setAttribute() {}, remove() {} }; constructor() { mock.constructed++ }; setPixelRatio() {}; setSize() {}; render() {}; dispose() { mock.disposed++ } },
  }
})
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({ GLTFLoader: class { async parseAsync() { mock.parsed++; return { scene: { traverse() {}, removeFromParent() {} } } } } }))
vi.mock('./vendor/retargeting-engine.js', () => ({ createAvatarRetargeter: () => ({ loadAvatar: () => ({ missingBones: [] }), setVideoDimensions() {}, applyFrame() {} }) }))
const clips = ['one', 'two'].map((id, tokenIndex) => ({ tokenIndex, motionIndex: 0, motionId: id, signId: id, caption: id }))
const container = () => ({ clientWidth: 400, clientHeight: 340, appendChild() {} }) as unknown as HTMLDivElement
beforeEach(() => {
  vi.clearAllMocks(); mock.constructed = 0; mock.disposed = 0; mock.parsed = 0; mock.now = 0; mock.raf = null
  vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('document', { baseURI: 'https://test.invalid/' })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('requestAnimationFrame', (fn: (time: number) => void) => { mock.raf = fn; return 1 })
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('performance', { now: () => mock.now })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new ArrayBuffer(8))))
})
afterEach(() => vi.unstubAllGlobals())
describe('prepared persistent renderer', () => {
  it('shares all prepared assets and retains one canvas/model across seeks, replay and clip endings', async () => {
    const resolve = vi.fn(async (clip: typeof clips[number]) => clip.motionId)
    const adapter = createRetargetingSequenceAdapter({ avatarUrl: '/avatar.glb', resolvePoseUrl: resolve })
    const owner = new AbortController(); await adapter.preload!(clips, owner.signal)
    const updates: SequencePlaybackSnapshot[] = []
    const player = await adapter.load(container(), clips, { signal: owner.signal, onUpdate: value => updates.push(parseSequencePlaybackSnapshot(value, clips.length, { stopAfterClip: true })), onError: error => { throw error }, stopAfterClip: true })
    expect(mock.constructed).toBe(1); expect(mock.parsed).toBe(1); expect(fetch).toHaveBeenCalledTimes(1); expect(loadPoseData).toHaveBeenCalledTimes(2)
    await player.play(); mock.now = 1100; mock.raf!(mock.now)
    expect(updates.at(-1)).toMatchObject({ state: 'ended', clipIndex: 0 })
    await player.seekClip(1); await player.play(); mock.now = 2200; mock.raf!(mock.now)
    expect(updates.at(-1)).toMatchObject({ state: 'ended', clipIndex: 1 })
    expect(mock.constructed).toBe(1); expect(mock.parsed).toBe(1); expect(fetch).toHaveBeenCalledTimes(1); expect(loadPoseData).toHaveBeenCalledTimes(2)
    await player.replay(); expect(updates.at(-1)).toMatchObject({ state: 'playing', clipIndex: 0 })
    owner.abort(); player.dispose(); expect(mock.disposed).toBe(1)
    const count = updates.length; mock.raf?.(3000); expect(updates).toHaveLength(count)
  })
  it('keeps existing default continuous sequence behavior', async () => {
    const adapter = createRetargetingSequenceAdapter({ avatarUrl: '/avatar.glb', resolvePoseUrl: async clip => clip.motionId })
    const updates: SequencePlaybackSnapshot[] = []
    const player = await adapter.load(container(), clips, { signal: new AbortController().signal, onUpdate: value => updates.push(parseSequencePlaybackSnapshot(value, clips.length)), onError() {} })
    await player.play(); mock.now = 1200; mock.raf!(mock.now)
    expect(updates.at(-1)).toMatchObject({ state: 'playing', clipIndex: 1 })
    mock.now = 2200; mock.raf!(mock.now)
    expect(updates.at(-1)).toMatchObject({ state: 'ended', clipIndex: 1 }); player.dispose()
  })
})

it('changes real avatar speed without reloading or resetting the current clip', async () => {
  const adapter = createRetargetingSequenceAdapter({ avatarUrl: '/avatar.glb', resolvePoseUrl: async clip => clip.motionId })
  const updates: SequencePlaybackSnapshot[] = []
  const player = await adapter.load(container(), clips, { signal: new AbortController().signal, stopAfterClip: true,
    onUpdate: value => updates.push(parseSequencePlaybackSnapshot(value, clips.length, { stopAfterClip: true })), onError: error => { throw error } })
  await player.seekClip(1); await player.setSpeed(0.5); await player.play()
  mock.now = 1000; mock.raf!(mock.now)
  expect(updates.at(-1)).toMatchObject({ state: 'playing', clipIndex: 1, speed: 0.5 })
  await player.pause(); await player.setSpeed(1.5)
  expect(updates.at(-1)).toMatchObject({ state: 'paused', clipIndex: 1, speed: 1.5 })
  await player.play(); mock.now = 1400; mock.raf!(mock.now)
  expect(updates.at(-1)).toMatchObject({ state: 'ended', clipIndex: 1, speed: 1.5 })
  expect(mock.constructed).toBe(1); expect(mock.parsed).toBe(1); player.dispose()
})
