import { describe, expect, it } from 'vitest'
import { motionAssetUrl } from './asset-url'
describe('downloadable motion asset', () => {
  it('prefers the signed URL over the private object key', () => {
    expect(motionAssetUrl({ assetUri: 'private/key.json.gz', assetUrl: 'https://storage.test/key?signature=one' })).toBe('https://storage.test/key?signature=one')
  })
  it('supports legacy HTTPS URI and local storage only', () => {
    expect(motionAssetUrl({ assetUri: 'https://storage.test/pose.json' })).toBe('https://storage.test/pose.json')
    expect(motionAssetUrl({ assetUri: 'http://localhost:9000/pose' })).toBe('http://localhost:9000/pose')
    for (const assetUri of ['private/key', 'javascript:alert(1)', 'https://user:password@storage.test/key', 'http://storage.test/key']) expect(() => motionAssetUrl({ assetUri })).toThrow()
  })
})
