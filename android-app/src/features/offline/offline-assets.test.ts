import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadOfflineAssets, offlineAssetsReady, clearOfflineAssets, sha256, PUBLIC_CACHE, type OfflineManifest } from './offline-assets'
const maps = new Map<string, Map<string, Response>>()
beforeEach(() => {
  maps.clear()
  vi.stubGlobal('location', { origin: 'https://app.test' })
  vi.stubGlobal('caches', {
    async open(name: string) { if (!maps.has(name)) maps.set(name, new Map()); const map = maps.get(name)!; return { async put(key: string, value: Response) { map.set(key, value.clone()) }, async match(key: string) { return map.get(key)?.clone() }, async keys() { return [...map.keys()] } } },
    async delete(name: string) { return maps.delete(name) }, async keys() { return [...maps.keys()] },
  })
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => vi.unstubAllGlobals())
async function fixture(): Promise<OfflineManifest> {
  const bytes = new TextEncoder().encode('model payload').buffer
  return { version: 'test', modelVersion: 'test', entries: [{ path: 'models/signtext/weights.bin', size: bytes.byteLength, sha256: await sha256(bytes) }] }
}
describe('public offline asset download', () => {
  it('verifies bytes before exposing the cache and sends no credentials', async () => {
    const manifest = await fixture()
    vi.mocked(fetch).mockResolvedValue(new Response('model payload'))
    const progress = vi.fn()
    expect(await offlineAssetsReady(manifest)).toBe(false)
    await downloadOfflineAssets(manifest, new AbortController().signal, progress)
    expect(await offlineAssetsReady(manifest)).toBe(true)
    expect(progress).toHaveBeenLastCalledWith(manifest.entries[0].size, manifest.entries[0].size)
    expect(vi.mocked(fetch).mock.calls[0][1]).toMatchObject({ credentials: 'omit', cache: 'no-store' })
    expect([...maps.keys()]).toEqual([PUBLIC_CACHE])
  })
  it('rejects a hash mismatch and removes temporary files', async () => {
    const manifest = await fixture(); vi.mocked(fetch).mockResolvedValue(new Response('wrong payload'))
    await expect(downloadOfflineAssets(manifest, new AbortController().signal, vi.fn())).rejects.toThrow('khớp')
    expect(await offlineAssetsReady(manifest)).toBe(false)
    expect([...maps.keys()].filter(key => key.includes('-download-'))).toEqual([])
  })
  it('does not report ready when cached bytes no longer match the manifest', async () => {
    const manifest = await fixture()
    vi.mocked(fetch).mockResolvedValue(new Response('model payload'))
    await downloadOfflineAssets(manifest, new AbortController().signal, vi.fn())
    const cache = await caches.open(PUBLIC_CACHE)
    await cache.put('https://app.test/models/signtext/weights.bin', new Response('other payload'))
    expect(await offlineAssetsReady(manifest)).toBe(false)
  })
  it('cancels without committing assets and clears only its public caches', async () => {
    const manifest = await fixture(); const controller = new AbortController()
    vi.mocked(fetch).mockImplementation(async () => { controller.abort(); return new Response('model payload') })
    await expect(downloadOfflineAssets(manifest, controller.signal, vi.fn())).rejects.toThrow()
    expect(await offlineAssetsReady(manifest)).toBe(false)
    maps.set('other-app-cache', new Map()); await clearOfflineAssets()
    expect([...maps.keys()]).toEqual(['other-app-cache'])
  })
})
