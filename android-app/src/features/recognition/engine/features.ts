import type { Point3 } from './types'

export const FRAME_DIM = 225 // pose 33*3 | tay trái 21*3 | tay phải 21*3 (khớp ai-pipeline/signtext/landmarks.py)
export const HAND_START = 99

/** Landmark thô của 1 frame -> vector 225: gốc = giữa 2 vai, scale = rộng vai; phần thiếu = 0. */
export function frameFeat(
  pose?: Point3[] | null,
  left?: Point3[] | null,
  right?: Point3[] | null,
): Float32Array {
  const out = new Float32Array(FRAME_DIM)
  if (!pose || pose.length < 13) return out
  const a = pose[11]
  const b = pose[12]
  const ox = (a.x + b.x) / 2
  const oy = (a.y + b.y) / 2
  const oz = (a.z + b.z) / 2
  const scale = Math.hypot(a.x - b.x, a.y - b.y) + 1e-6
  let k = 0
  for (const [pts, n] of [
    [pose, 33],
    [left, 21],
    [right, 21],
  ] as const) {
    for (let i = 0; i < n; i++) {
      const p = pts?.[i]
      if (p) {
        out[k] = (p.x - ox) / scale
        out[k + 1] = (p.y - oy) / scale
        out[k + 2] = (p.z - oz) / scale
      }
      k += 3
    }
  }
  return out
}

const HAND_BLOCKS = [
  [HAND_START, 162],
  [162, FRAME_DIM],
] as const

/**
 * pp2 (trùng train.fill_hands): frame mất 1 tay (khối toàn 0) -> nội suy tuyến tính theo thời gian từ frame có tay,
 * 2 đầu giữ giá trị gần nhất. Trả mảng mới, không sửa frames.
 */
export function fillHands(frames: ArrayLike<number>[]): Float32Array[] {
  const out = frames.map((f) => Float32Array.from(f))
  for (const [s, e] of HAND_BLOCKS) {
    const ok: number[] = []
    out.forEach((f, t) => {
      for (let j = s; j < e; j++)
        if (f[j] !== 0) {
          ok.push(t)
          break
        }
    })
    if (ok.length === 0 || ok.length === out.length) continue
    let k = 0 // ok[k] = frame có tay gần nhất bên phải hoặc bằng t
    out.forEach((f, t) => {
      while (k < ok.length && ok[k] < t) k++
      if (ok[k] === t) return
      const r = ok[Math.min(k, ok.length - 1)]
      const l = ok[Math.max(k - 1, 0)]
      const w = r === l ? 0 : (t - l) / (r - l)
      for (let j = s; j < e; j++) f[j] = out[l][j] * (1 - w) + out[r][j] * w
    })
  }
  return out
}

/** Nội suy tuyến tính chuỗi frame về n bước rồi trải phẳng (n*dim); trùng np.interp trong train.resample. */
export function resampleFlat(frames: ArrayLike<number>[], n: number, dim = FRAME_DIM): Float32Array {
  const out = new Float32Array(n * dim)
  const len = frames.length
  for (let t = 0; t < n; t++) {
    const pos = len > 1 && n > 1 ? (t / (n - 1)) * (len - 1) : 0
    const i0 = Math.min(Math.floor(pos), len - 1)
    const i1 = Math.min(i0 + 1, len - 1)
    const w = pos - i0
    const f0 = frames[i0]
    const f1 = frames[i1]
    for (let j = 0; j < dim; j++) out[t * dim + j] = f0[j] * (1 - w) + f1[j] * w
  }
  return out
}
