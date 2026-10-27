import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

import type { PoseData, PoseFrame } from '../motion.types'
import {
  createAvatarRetargeter,
} from '../vendor/retargeting-engine.js'

import './motion-sample.css'

type LoadStatus = 'loading' | 'ready' | 'error'

interface PlaybackClock {
  playing: boolean
  time: number
  speed: number
  duration: number
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isLandmark(value: unknown): boolean {
  return (
    isRecord(value) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y) &&
    isFiniteNumber(value.z) &&
    (value.v === undefined || isFiniteNumber(value.v))
  )
}

function isPointArray(
  value: unknown,
  expectedLength: number,
): boolean {
  return (
    Array.isArray(value) &&
    (value.length === 0 || value.length === expectedLength) &&
    value.every(isLandmark)
  )
}

function isFrame(value: unknown): value is PoseFrame {
  if (
    !isRecord(value) ||
    !isFiniteNumber(value.t) ||
    !isPointArray(value.body, 33)
  ) {
    return false
  }

  for (const field of [
    'body_world',
    'right_hand',
    'left_hand',
    'right_hand_world',
    'left_hand_world',
  ]) {
    const points = value[field]
    const expectedLength = field === 'body_world' ? 33 : 21

    if (
      points !== undefined &&
      points !== null &&
      !isPointArray(points, expectedLength)
    ) {
      return false
    }
  }

  return true
}

function parsePose(value: unknown): PoseData {
  if (
    !isRecord(value) ||
    typeof value.word !== 'string' ||
    !isFiniteNumber(value.fps) ||
    value.fps <= 0 ||
    !isFiniteNumber(value.video_width) ||
    value.video_width <= 0 ||
    !isFiniteNumber(value.video_height) ||
    value.video_height <= 0 ||
    !Number.isInteger(value.n_frames) ||
    !Array.isArray(value.frames) ||
    value.frames.length < 2 ||
    value.n_frames !== value.frames.length ||
    !value.frames.every(isFrame)
  ) {
    throw new Error('File pose không đúng định dạng.')
  }

  return value as unknown as PoseData
}

function disposeAvatar(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  const skeletons = new Set<THREE.Skeleton>()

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

  skeletons.forEach((skeleton) => skeleton.dispose())
  textures.forEach((texture) => texture.dispose())
  materials.forEach((material) => material.dispose())
  geometries.forEach((geometry) => geometry.dispose())
}

export function MotionSamplePage() {
  const containerRef = useRef<HTMLDivElement>(null)

  const clockRef = useRef<PlaybackClock>({
    playing: false,
    time: 0,
    speed: 1,
    duration: 0,
  })

  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [message, setMessage] = useState('')
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)

  useEffect(() => {
    const element = containerRef.current
    if (!element) return

    const container: HTMLDivElement = element
    const controller = new AbortController()
    const clock = clockRef.current

    let active = true
    let released = false
    let frameId: number | null = null
    let observer: ResizeObserver | null = null
    let renderer: THREE.WebGLRenderer | null = null
    let avatar: THREE.Object3D | null = null

    clock.playing = false
    clock.time = 0
    clock.duration = 0

    setStatus('loading')
    setMessage('')
    setPlaying(false)

    function release(): void {
      if (released) return
      released = true

      if (frameId !== null) {
        cancelAnimationFrame(frameId)
        frameId = null
      }

      observer?.disconnect()
      observer = null

      if (avatar) {
        disposeAvatar(avatar)
        avatar.removeFromParent()
        avatar = null
      }

      if (renderer) {
        renderer.dispose()
        renderer.domElement.remove()
        renderer = null
      }
    }

    async function initialize(): Promise<void> {
      const base =
        `${import.meta.env.BASE_URL}motion/retargeting/`

      try {
        const response = await fetch(`${base}toi_pose.json`, {
          signal: controller.signal,
        })

        if (!response.ok) {
          throw new Error(
            `Không tải được pose: HTTP ${response.status}.`,
          )
        }

        const body: unknown = await response.json()
        const pose = parsePose(body)

        if (!active) return

        const gltf = await new GLTFLoader().loadAsync(
          `${base}harry.glb`,
        )

        if (!active) {
          disposeAvatar(gltf.scene)
          return
        }

        avatar = gltf.scene

        const scene = new THREE.Scene()
        scene.background = new THREE.Color('#edf4f2')
        scene.add(avatar)

        const ambientLight = new THREE.HemisphereLight(
          0xffffff,
          0x52645c,
          3,
        )
        scene.add(ambientLight)

        const directionalLight = new THREE.DirectionalLight(
          0xffffff,
          3,
        )
        directionalLight.position.set(3, 4, 5)
        scene.add(directionalLight)

        const retargeter = createAvatarRetargeter(THREE)
        const report = retargeter.loadAvatar(avatar)

        if (report.missingBones.length > 0) {
          throw new Error(
            `Avatar thiếu bone: ${report.missingBones.join(', ')}.`,
          )
        }

        retargeter.setVideoDimensions(
          pose.video_width,
          pose.video_height,
        )
        retargeter.applyFrame(pose.frames[0])

        const camera = new THREE.PerspectiveCamera(
          35,
          1,
          0.01,
          100,
        )

        const box = new THREE.Box3().setFromObject(avatar)
        const center = box.getCenter(new THREE.Vector3())
        const size = box.getSize(new THREE.Vector3())

        const view = new THREE.WebGLRenderer({
          antialias: true,
        })
        renderer = view

        view.setPixelRatio(
          Math.min(window.devicePixelRatio || 1, 2),
        )
        view.domElement.className = 'motion-sample-canvas'
        view.domElement.setAttribute('role', 'img')
        view.domElement.setAttribute(
          'aria-label',
          'Avatar Harry phát dữ liệu chuyển động mẫu tôi',
        )

        container.appendChild(view.domElement)

        function resize(): void {
          const width = Math.max(container.clientWidth, 1)
          const height = Math.max(container.clientHeight, 1)

          camera.aspect = width / height

          const halfFov = THREE.MathUtils.degToRad(
            camera.fov / 2,
          )

          const fitHeight =
            size.y / (2 * Math.tan(halfFov))

          const fitWidth =
            size.x / (
              2 * Math.tan(halfFov) * camera.aspect
            )

          const distance =
            Math.max(fitHeight, fitWidth, 1) * 1.3

          camera.position.set(
            center.x,
            center.y,
            center.z + distance,
          )
          camera.lookAt(center)
          camera.updateProjectionMatrix()

          view.setSize(width, height, false)
        }

        resize()

        observer = new ResizeObserver(resize)
        observer.observe(container)

        clock.duration =
          (pose.frames.length - 1) / pose.fps

        let previousTime = performance.now()
        let previousFrame = -1

        function tick(now: number): void {
          if (!active || released) return

          try {
            const elapsed = Math.max(
              0,
              (now - previousTime) / 1000,
            )
            previousTime = now

            if (clock.playing) {
              clock.time = Math.min(
                clock.duration,
                clock.time + elapsed * clock.speed,
              )

              if (clock.time >= clock.duration) {
                clock.playing = false
                setPlaying(false)
              }
            }

            const index = Math.min(
              pose.frames.length - 1,
              Math.floor(clock.time * pose.fps),
            )

            if (index !== previousFrame) {
              retargeter.applyFrame(pose.frames[index])
              previousFrame = index
            }

            view.render(scene, camera)
            frameId = requestAnimationFrame(tick)
          } catch (error) {
            clock.playing = false
            setPlaying(false)
            setStatus('error')
            setMessage(
              error instanceof Error
                ? error.message
                : 'Không phát được chuyển động.',
            )

            release()
          }
        }

        setMessage(
          `${pose.n_frames} frame · ${pose.fps} FPS · ` +
          `${report.mappedCount}/${report.totalMapped} bone`,
        )
        setStatus('ready')

        frameId = requestAnimationFrame(tick)
      } catch (error) {
        if (!active) return

        clock.playing = false
        setPlaying(false)
        setStatus('error')
        setMessage(
          error instanceof Error
            ? error.message
            : 'Không tải được avatar hoặc pose.',
        )

        release()
      }
    }

    void initialize()

    return () => {
      active = false
      clock.playing = false
      controller.abort()
      release()
    }
  }, [attempt])

  function togglePlayback(): void {
    const clock = clockRef.current

    if (!clock.playing && clock.time >= clock.duration) {
      clock.time = 0
    }

    clock.playing = !clock.playing
    setPlaying(clock.playing)
  }

  function replay(): void {
    clockRef.current.time = 0
    clockRef.current.playing = true
    setPlaying(true)
  }

  return (
    <main className="motion-sample-page">
      <Link className="motion-sample-back" to="/home">
        Về trang chủ
      </Link>

      <header className="motion-sample-heading">
        <h1>Kiểm tra Motion: tôi</h1>

        <p>
          Dữ liệu mẫu do Trân bàn giao. Chưa liên kết catalog
          và chưa xác nhận độ đúng của ký hiệu.
        </p>
      </header>

      <div
        ref={containerRef}
        className="motion-sample-viewport"
        aria-busy={status === 'loading'}
      />

      <p
        className={
          status === 'error'
            ? 'motion-sample-status motion-sample-status-error'
            : 'motion-sample-status'
        }
        role={status === 'error' ? 'alert' : 'status'}
      >
        {status === 'loading'
          ? 'Đang tải avatar và dữ liệu chuyển động…'
          : message}
      </p>

      {status === 'error' ? (
        <button
          className="motion-sample-button"
          type="button"
          onClick={() => setAttempt((value) => value + 1)}
        >
          Thử lại
        </button>
      ) : (
        <div className="motion-sample-controls">
          <button
            className="motion-sample-button"
            type="button"
            disabled={status !== 'ready'}
            onClick={togglePlayback}
          >
            {playing ? 'Tạm dừng' : 'Phát'}
          </button>

          <button
            className="motion-sample-button motion-sample-button-secondary"
            type="button"
            disabled={status !== 'ready'}
            onClick={replay}
          >
            Phát lại
          </button>

          <label className="motion-sample-speed">
            <span>Tốc độ</span>

            <select
              value={speed}
              disabled={status !== 'ready'}
              onChange={(event) => {
                const nextSpeed = Number(event.target.value)

                clockRef.current.speed = nextSpeed
                setSpeed(nextSpeed)
              }}
            >
              <option value={0.5}>0.5×</option>
              <option value={1}>1×</option>
              <option value={1.5}>1.5×</option>
            </select>
          </label>
        </div>
      )}
    </main>
  )
}