import type { ModelMeta } from './types'

export interface SignModel {
  meta: ModelMeta
  /** x: vector đã resample (T*225) -> xác suất theo thứ tự meta.classes. */
  predictProba(x: Float32Array): Float64Array
}

/** Logistic regression đa lớp (StandardScaler + softmax), trọng số xuất từ `python -m signtext export-web`. */
export function createModel(meta: ModelMeta, weights: Float32Array): SignModel {
  const { mean, scale, coef, intercept } = meta.layout
  const D = meta.dim
  const K = meta.classes.length
  return {
    meta,
    predictProba(x) {
      const z = new Float64Array(K)
      for (let k = 0; k < K; k++) {
        let s = weights[intercept + k]
        const row = coef + k * D
        for (let d = 0; d < D; d++) s += weights[row + d] * ((x[d] - weights[mean + d]) / weights[scale + d])
        z[k] = s
      }
      const max = Math.max(...z)
      let sum = 0
      for (let k = 0; k < K; k++) {
        z[k] = Math.exp(z[k] - max)
        sum += z[k]
      }
      for (let k = 0; k < K; k++) z[k] /= sum
      return z
    },
  }
}

export async function loadModel(baseUrl: string): Promise<SignModel> {
  const [meta, buf] = await Promise.all([
    fetch(`${baseUrl}/meta.json`).then((r) => {
      if (!r.ok) throw new Error(`meta.json ${r.status}`)
      return r.json() as Promise<ModelMeta>
    }),
    fetch(`${baseUrl}/weights.bin`).then((r) => {
      if (!r.ok) throw new Error(`weights.bin ${r.status}`)
      return r.arrayBuffer()
    }),
  ])
  const weights = new Float32Array(buf)
  if (weights.length !== meta.floats) throw new Error('weights.bin không khớp meta.json')
  // crypto.subtle chỉ có ở secure context (https/localhost/Capacitor); thiếu thì bỏ qua, độ dài đã kiểm ở trên.
  if (meta.weightsSha256 && globalThis.crypto?.subtle && (await sha256Hex(buf)) !== meta.weightsSha256)
    throw new Error('weights.bin sai checksum so với meta.json')
  return createModel(meta, weights)
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf))
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('')
}
