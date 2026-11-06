import { describe, expect, it } from 'vitest'
import { parseRecognitionSnapshot } from './recognition.adapter'
const snapshot = { state: 'no_hand', result: null, timestamp: '2026-11-06T12:00:00Z', diagnostics: { framesProcessed: 12, poseDetected: true, leftHandDetected: false, rightHandDetected: false } }
describe('camera diagnostics contract', () => {
  it('preserves a copied real tracking status without inventing a result', () => {
    const output = parseRecognitionSnapshot(snapshot)
    expect(output.diagnostics).toEqual(snapshot.diagnostics)
    expect(output.diagnostics).not.toBe(snapshot.diagnostics)
    expect(output.result).toBeNull()
  })
  it.each([-1, NaN, 1.5, '10'])('rejects invalid frame count %s', framesProcessed => {
    expect(() => parseRecognitionSnapshot({ ...snapshot, diagnostics: { ...snapshot.diagnostics, framesProcessed } })).toThrow()
  })
})
