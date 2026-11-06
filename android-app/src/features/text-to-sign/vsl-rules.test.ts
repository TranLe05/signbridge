import { describe, expect, it } from 'vitest'
import cases from '../../../../shared/translation-rule-cases.json'
import { applyVslRules } from './vsl-rules'
// Compatibility tests only. Production displays the persisted API gloss.
describe('shared QT1–QT5 contract', () => {
  it.each(cases)('$source', ({ source, gloss }) => {
    expect(applyVslRules(source)?.gloss ?? null).toBe(gloss)
  })
})
