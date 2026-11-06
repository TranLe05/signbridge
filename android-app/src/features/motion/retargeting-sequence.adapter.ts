import { samplePoseFrame } from './motion.sampling'
import type {
  SequenceClipReference,
  SequencePlayback,
  SequencePlaybackAdapter,
  SequencePlaybackSnapshot,
  SequencePlaybackSpeed,
  SequencePlaybackState,
} from '../text-to-sign/sequence-playback.adapter'
import { prepareSequencePoses, createSequenceResourceCache } from './sequence-resources'
import { loadPoseData } from './motion.pose'
import { prepareSmoothMotionClips } from './motion.transitions'

import './motion-renderer.css'

interface RetargetingSequenceOptions {
  avatarUrl: string

  resolvePoseUrl(
    clip: SequenceClipReference,
    signal: AbortSignal,
  ): Promise<string>
}

const SPEEDS: readonly SequencePlaybackSpeed[] = [0.5, 1, 1.5]

function abortError(): DOMException {
  return new DOMException(
    'Đã hủy trình phát chuyển động.',
    'AbortError',
  )
}

export function createRetargetingSequenceAdapter(
  config: RetargetingSequenceOptions,
): SequencePlaybackAdapter {
  const modules = () => Promise.all([
    import('three'), import('three/examples/jsm/loaders/GLTFLoader.js'), import('./vendor/retargeting-engine.js'),
  ])
  const resources = createSequenceResourceCache(async (clips, signal) => {
    // Start GLB and bounded pose requests together. Parse the GLB only once per mounted renderer.
    const controller = new AbortController()
    const combined = AbortSignal.any([signal, controller.signal, AbortSignal.timeout(60_000)])
    try {
      const [poses, avatar] = await Promise.all([
        prepareSequencePoses(clips, combined, config.resolvePoseUrl, loadPoseData),
        fetch(config.avatarUrl, { signal: combined }).then(async response => {
          if (!response.ok) throw new Error(`Không tải được avatar: HTTP ${response.status}.`)
          return response.arrayBuffer()
        }),
        modules(),
      ])
      combined.throwIfAborted()
      return { poses: prepareSmoothMotionClips(clips, poses), avatar }
    } catch (error) { controller.abort(); throw error }
  })
  return {
    preload: resources.preload,
    async load(container, clips, options): Promise<SequencePlayback> {
      const { signal, onUpdate, onError } = options

      signal.throwIfAborted()

      if (clips.length === 0) {
        throw new Error('Chuỗi chưa có chuyển động để phát.')
      }

      // Tải thư viện 3D khi cần mở trình phát.
      const [THREE, loaderModule, engineModule] = await modules()

      signal.throwIfAborted()

      let disposed = false
      let frameId: number | null = null
      let observer: ResizeObserver | null = null
      let renderer: InstanceType<typeof THREE.WebGLRenderer> | null = null
      let avatar: InstanceType<typeof THREE.Object3D> | null = null

      function disposeObject(
        root: InstanceType<typeof THREE.Object3D>,
      ): void {
        const geometries = new Set<
          InstanceType<typeof THREE.BufferGeometry>
        >()
        const materials = new Set<
          InstanceType<typeof THREE.Material>
        >()
        const textures = new Set<
          InstanceType<typeof THREE.Texture>
        >()
        const skeletons = new Set<
          InstanceType<typeof THREE.Skeleton>
        >()

        root.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            geometries.add(object.geometry)

            const list = Array.isArray(object.material)
              ? object.material
              : [object.material]

            for (const material of list) {
              materials.add(material)

              for (const value of Object.values(material)) {
                if (value instanceof THREE.Texture) {
                  textures.add(value)
                }
              }
            }
          }

          if (object instanceof THREE.SkinnedMesh) {
            skeletons.add(object.skeleton)
          }
        })

        skeletons.forEach((item) => item.dispose())
        textures.forEach((item) => item.dispose())
        materials.forEach((item) => item.dispose())
        geometries.forEach((item) => item.dispose())
      }

      function dispose(): void {
        if (disposed) return
        disposed = true

        signal.removeEventListener('abort', dispose)

        if (frameId !== null) {
          cancelAnimationFrame(frameId)
          frameId = null
        }

        observer?.disconnect()
        observer = null

        if (avatar) {
          disposeObject(avatar)
          avatar.removeFromParent()
          avatar = null
        }

        if (renderer) {
          renderer.dispose()
          renderer.domElement.remove()
          renderer = null
        }
      }

      function ensureActive(): void {
        if (disposed || signal.aborted) {
          throw abortError()
        }
      }

      function fail(error: unknown): void {
        if (disposed || signal.aborted) return

        try {
          onError(error)
        } finally {
          dispose()
        }
      }

      signal.addEventListener('abort', dispose, { once: true })

      try {
        const { poses, avatar: avatarBytes } = await resources.get(clips, signal)
        ensureActive()
        const assetBase = new URL('.', new URL(config.avatarUrl, document.baseURI)).href
        const gltf = await new loaderModule.GLTFLoader().parseAsync(avatarBytes, assetBase)

        if (disposed || signal.aborted) {
          disposeObject(gltf.scene)
          throw abortError()
        }

        const model = gltf.scene
        avatar = model

        const scene = new THREE.Scene()
        scene.background = new THREE.Color('#edf4f2')
        scene.add(model)

        scene.add(
          new THREE.HemisphereLight(0xffffff, 0x52645c, 3),
        )

        const light = new THREE.DirectionalLight(0xffffff, 3)
        light.position.set(3, 4, 5)
        scene.add(light)

        const retargeter = engineModule.createAvatarRetargeter(THREE)
        const report = retargeter.loadAvatar(model)

        if (report.missingBones.length > 0) {
          throw new Error(
            `Avatar thiếu bone: ${report.missingBones.join(', ')}.`,
          )
        }

        const firstPose = poses[0]

        retargeter.setVideoDimensions(
          firstPose.video_width,
          firstPose.video_height,
        )
        retargeter.applyFrame(firstPose.frames[0])

        const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100)

                const box = new THREE.Box3().setFromObject(model)
        const size = box.getSize(new THREE.Vector3())

        // Khung nhìn phần thân trên, có khoảng trống phía trên đầu.
        const upperBodyBottom = box.min.y + size.y * 0.42
        const upperBodyTop = box.max.y + size.y * 0.04

        const focusCenter = new THREE.Vector3(
          (box.min.x + box.max.x) / 2,
          (upperBodyBottom + upperBodyTop) / 2,
          (box.min.z + box.max.z) / 2,
        )

        const focusHeight = upperBodyTop - upperBodyBottom

        // Chừa chiều ngang để bàn tay không bị cắt khi đưa sang hai bên.
        const focusWidth = Math.max(size.x, size.y * 0.85)

        const view = new THREE.WebGLRenderer({ antialias: true })
        renderer = view

        view.setPixelRatio(
          Math.min(window.devicePixelRatio || 1, 2),
        )
        view.domElement.className = 'motion-renderer-canvas'
        view.domElement.setAttribute('role', 'img')
        view.domElement.setAttribute(
          'aria-label',
          'Avatar phát chuỗi ký hiệu',
        )

        container.appendChild(view.domElement)

                function resize(): void {
          if (disposed) return

          const width = Math.max(container.clientWidth, 1)
          const height = Math.max(container.clientHeight, 1)

          camera.aspect = width / height

          const halfFov = THREE.MathUtils.degToRad(
            camera.fov / 2,
          )

          const fitHeight =
            focusHeight / (2 * Math.tan(halfFov))

          const fitWidth =
            focusWidth /
            (2 * Math.tan(halfFov) * camera.aspect)

          const distance =
            Math.max(fitHeight, fitWidth) * 1.12 +
            size.z / 2

          camera.position.set(
            focusCenter.x,
            focusCenter.y - distance * Math.tan(THREE.MathUtils.degToRad(4)),
            focusCenter.z + distance,
          )

          camera.lookAt(focusCenter)
          camera.updateProjectionMatrix()

          view.setSize(width, height, false)
        }

        resize()

        observer = new ResizeObserver(() => {
          try {
            resize()
          } catch (error) {
            fail(error)
          }
        })
        observer.observe(container)

        const starts: number[] = []
        let duration = 0

        for (const pose of poses) {
          starts.push(duration)
          duration += pose.frames.length / pose.fps
        }

        let state: SequencePlaybackState = 'ready'
        let speed: SequencePlaybackSpeed = 1
        let time = 0
        let clipIndex = 0
        let previousTime = performance.now()
        let renderedClip = -1
        let renderedFrame = -1
        let lastSnapshotKey = ''

        function emit(): void {
          if (disposed || signal.aborted) return

          const key = `${state}:${clipIndex}:${speed}`
          if (key === lastSnapshotKey) return

          lastSnapshotKey = key

          const snapshot: SequencePlaybackSnapshot = {
            state,
            clipIndex,
            speed,
          }

          onUpdate(snapshot)
        }

        function draw(): void {
          let nextClip = options.stopAfterClip ? clipIndex : 0

          while (!options.stopAfterClip && (
            nextClip + 1 < starts.length &&
            time >= starts[nextClip + 1]
          )) {
            nextClip += 1
          }

          clipIndex = nextClip

          const pose = poses[clipIndex]
          const localTime = Math.max(
            0,
            time - starts[clipIndex],
          )

          const frameIndex = Math.min(
            pose.frames.length - 1,
            Math.floor(localTime * pose.fps),
          )

          if (
            clipIndex !== renderedClip ||
            frameIndex !== renderedFrame || state === 'playing'
          ) {
            if (clipIndex !== renderedClip) {
              retargeter.setVideoDimensions(
                pose.video_width,
                pose.video_height,
              )
            }

            retargeter.applyFrame(samplePoseFrame(pose, localTime))
            renderedClip = clipIndex
            renderedFrame = frameIndex
          }

          view.render(scene, camera)
        }

        function synchronize(now: number): void {
          const elapsed = Math.max(
            0,
            (now - previousTime) / 1000,
          )
          previousTime = now

          if (state === 'playing') {
            const boundary = options.stopAfterClip ? starts[clipIndex] + poses[clipIndex].frames.length / poses[clipIndex].fps : duration
            time = Math.min(boundary, time + elapsed * speed)

            if (time >= boundary) {
              state = 'ended'
            }
          }

          draw()
          emit()
        }

        function tick(now: number): void {
          frameId = null

          if (disposed || signal.aborted) return

          try {
            synchronize(now)

            if (!disposed && !signal.aborted) {
              frameId = requestAnimationFrame(tick)
            }
          } catch (error) {
            fail(error)
          }
        }

        function updateCommand(
          command: () => void,
        ): Promise<void> {
          try {
            ensureActive()

            synchronize(performance.now())
            ensureActive()

            command()
            previousTime = performance.now()

            draw()
            emit()
            ensureActive()

            return Promise.resolve()
          } catch (error) {
            return Promise.reject(error)
          }
        }

        draw()
        emit()
        ensureActive()

        frameId = requestAnimationFrame(tick)

        return {
          play() {
            return updateCommand(() => {
              if (state === 'ended') {
                time = options.stopAfterClip ? starts[clipIndex] : 0
              }

              state = 'playing'
            })
          },

          pause() {
            return updateCommand(() => {
              if (state !== 'ended') {
                state = 'paused'
              }
            })
          },

          replay() {
            return updateCommand(() => {
              time = 0
              if (options.stopAfterClip) clipIndex = 0
              state = 'playing'
            })
          },

          seekClip(index) {
            return updateCommand(() => {
              if (
                !Number.isSafeInteger(index) ||
                index < 0 ||
                index >= poses.length
              ) {
                throw new Error(
                  'Vị trí chuyển động không hợp lệ.',
                )
              }

              time = starts[index]
              if (options.stopAfterClip) clipIndex = index

              if (state !== 'playing') {
                state = 'paused'
              }
            })
          },

          setSpeed(nextSpeed) {
            return updateCommand(() => {
              if (!SPEEDS.includes(nextSpeed)) {
                throw new Error('Tốc độ phát không hợp lệ.')
              }

              speed = nextSpeed
            })
          },

          dispose,
        }
      } catch (error) {
        dispose()
        throw error
      }
    },
  }
}
