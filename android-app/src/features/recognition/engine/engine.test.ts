/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { RecognitionAdapter } from './adapter'
import { FRAME_DIM, fillHands, frameFeat, resampleFlat } from './features'
import { createModel, loadModel } from './model'
import type { SignModel } from './model'
import { toSimplified, toStandard, toStandardFromSimplified } from './normalizer'
import type { ModelMeta, Point3 } from './types'

const PUBLIC = new URL('../../../../public/models/signtext/', import.meta.url)
const meta = JSON.parse(readFileSync(new URL('meta.json', PUBLIC), 'utf-8')) as ModelMeta
const raw = readFileSync(new URL('weights.bin', PUBLIC))
const weights = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
const parity = JSON.parse(readFileSync(new URL('./__fixtures__/parity.json', import.meta.url), 'utf-8')) as {
  sequences: { video: string; frames: number[][]; proba: number[] }[]
  frame: { pose: Point3[]; left: Point3[]; right: null; expect: number[] }
}

describe('khớp với Python (ai-pipeline/signtext)', () => {
  it('frameFeat cho cùng vector 225 với landmarks.frame_feat', () => {
    const f = frameFeat(parity.frame.pose, parity.frame.left, parity.frame.right)
    expect(f.length).toBe(FRAME_DIM)
    parity.frame.expect.forEach((v, i) => expect(f[i]).toBeCloseTo(v, 4))
  })

  it('xác suất của model trùng predict_proba của sklearn trên chuỗi landmark thật', () => {
    const model = createModel(meta, weights)
    for (const s of parity.sequences) {
      const p = model.predictProba(resampleFlat(s.frames, meta.T))
      const best = p.indexOf(Math.max(...p))
      expect(best).toBe(s.proba.indexOf(Math.max(...s.proba)))
      s.proba.forEach((v, k) => expect(p[k]).toBeCloseTo(v, 4))
    }
  })

  it('fillHands nội suy tay bị mất giống train.fill_hands (pp2)', () => {
    const frames = Array.from({ length: 5 }, () => {
      const f = new Float32Array(FRAME_DIM).fill(1, 0, 99)
      f.fill(7, 162)
      return f
    })
    frames[1].fill(2, 99, 162)
    frames[3].fill(4, 99, 162)
    const out = fillHands(frames)
    expect(out.map((f) => f[99])).toEqual([2, 2, 3, 4, 4])
    expect(out.every((f) => f[200] === 7 && f[0] === 1)).toBe(true)
    expect(frames[0][99]).toBe(0) // không sửa đầu vào
  })
})

// --- state machine (cùng 4 case với ai-pipeline/tests/test_pipeline.py) ---
const IDS = Array.from({ length: 10 }, (_, i) => `S${i.toString(16).toUpperCase().padStart(6, '0')}`)
const fake = (top: number): SignModel => ({
  meta: { ...meta, classes: IDS, names: IDS.map((_, i) => (i ? `Sign${i}` : 'Học')) },
  predictProba: () => Float64Array.from([top, ...Array(9).fill((1 - top) / 9)]),
})
const moving = (i: number) => {
  const f = new Float32Array(FRAME_DIM)
  f.fill(1 + (i % 2), 99)
  return f
}
const run = (a: RecognitionAdapter, frames: Float32Array[]) =>
  frames.flatMap((f, i) => {
    const p = a.push(f, i)
    return p ? [p] : []
  })
const frames = (n: number) => Array.from({ length: n }, (_, i) => moving(i))

describe('RecognitionAdapter', () => {
  it('unknown / low_confidence / recognized và dedup', () => {
    expect(run(new RecognitionAdapter(fake(0.1)), frames(60)).at(-1)?.state).toBe('unknown')
    expect(run(new RecognitionAdapter(fake(0.3)), frames(60)).at(-1)?.state).toBe('low_confidence')
    const rec = run(new RecognitionAdapter(fake(0.9)), frames(60)).filter((p) => p.state === 'recognized')
    expect(rec).toHaveLength(1)
    expect(rec[0].signName).toBe('Học')
    expect(rec[0].textStandard).toBe('Học.')
  })

  it('mất tay thì reset và cho phép phát lại cùng sign', () => {
    const a = new RecognitionAdapter(fake(0.9))
    const out = run(a, [...frames(40), ...Array.from({ length: 10 }, () => new Float32Array(FRAME_DIM)), ...frames(40)])
    expect(out.map((p) => p.state).filter((s) => s === 'recognized' || s === 'no_hand')).toEqual(['recognized', 'no_hand', 'recognized'])
  })

  it('idle khi tay đứng yên', () => {
    const still = new Float32Array(FRAME_DIM).fill(1, 99)
    expect(run(new RecognitionAdapter(fake(0.9)), Array.from({ length: 40 }, () => still)).at(-1)?.state).toBe('idle')
  })

  it('ghi reject rate', () => {
    const a = new RecognitionAdapter(fake(0.3))
    run(a, frames(60))
    expect(a.rejectRate()).toBe(1)
  })
})

describe('normalizer', () => {
  it('luật câu chuẩn', () => {
    expect(toStandard(['tôi', 'đau', 'đau', 'đầu'])).toBe('Tôi đau đầu.')
    expect(toStandard(['@Lan', 'khám bệnh', '<unk>', '14:30'])).toBe('Lan khám bệnh 14:30.')
    expect(toStandard(['<unk>', '<unk>'])).toBe('<unk> <unk>')
  })

  it('chuẩn <-> dễ hiểu giữ tên riêng, số, giờ, ngày', () => {
    const s = '@Lan đến bệnh viện lúc 14:30 ngày 25/10 để xét nghiệm.'
    const simple = toSimplified(s)
    expect(simple).toContain('nơi chữa bệnh')
    expect(simple).toContain('@Lan')
    expect(simple).toContain('14:30')
    expect(toStandardFromSimplified(simple)).toBe(s)
    expect(toSimplified('Phụ huynh đến.')).toBe('Bố mẹ học sinh đến.')
    expect(toSimplified('Tôi đi học.')).toBe('Tôi đi học.')
  })
})

// --- C04: artifact FE khớp checksum ghi trong meta.json / release ---
describe('artifact model', () => {
  it('weights.bin khớp weightsSha256 trong meta.json', async () => {
    const { sha256Hex } = await import('./model')
    const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer
    expect(meta.weightsSha256).toBeTruthy()
    expect(await sha256Hex(buf)).toBe(meta.weightsSha256)
  })
  it('loadModel từ chối weights.bin bị sửa 1 byte (safe-fallback: không chạy model sai)', async () => {
    const bad = new Uint8Array(raw.byteLength)
    bad.set(raw)
    bad[100] ^= 1
    const reply = (body: BodyInit) => Promise.resolve(new Response(body))
    const fetchMock = (url: string | URL | Request) =>
      String(url).endsWith('meta.json') ? reply(JSON.stringify(meta)) : reply(bad.buffer as ArrayBuffer)
    const orig = globalThis.fetch
    globalThis.fetch = fetchMock as typeof fetch
    try {
      await expect(loadModel('/x')).rejects.toThrow('checksum')
    } finally {
      globalThis.fetch = orig
    }
  })
})
