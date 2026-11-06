export const PUBLIC_CACHE = typeof __SB_PUBLIC_CACHE__ === 'string' ? __SB_PUBLIC_CACHE__ : 'signbridge-public-assets-dev'
export interface OfflineManifest { version: string; modelVersion: string; entries: Array<{ path: string; size: number; sha256: string }> }
const allowed = /^(?:models\/(?:signtext\/(?:meta\.json|weights\.bin)|holistic_landmarker\.task)|mediapipe\/wasm\/[a-z0-9_]+\.(?:js|wasm)|motion\/retargeting\/harry\.glb|videos\/sol\/south\/catalog-videos\.json|data\/text-simplifier\.v1\.json)$/
export async function sha256(bytes: ArrayBuffer): Promise<string> { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('') }
export async function loadOfflineManifest(signal?: AbortSignal): Promise<OfflineManifest> {
  const response = await fetch(`${import.meta.env.BASE_URL}offline-assets.json`, { signal, credentials: 'omit', cache: 'no-store' })
  if (!response.ok) throw new Error('Chưa tải được danh sách tài nguyên ngoại tuyến.')
  const row: OfflineManifest = await response.json()
  if (!row || typeof row.version !== 'string' || typeof row.modelVersion !== 'string' || !Array.isArray(row.entries) || !row.entries.length || row.entries.length > 30 || !row.entries.every(entry => entry && typeof entry.path === 'string' && allowed.test(entry.path) && Number.isSafeInteger(entry.size) && entry.size > 0 && entry.size < 200 * 1024 * 1024 && /^[a-f0-9]{64}$/.test(entry.sha256))) throw new Error('Danh sách tài nguyên không hợp lệ.')
  if (new Set(row.entries.map(entry => entry.path)).size !== row.entries.length) throw new Error('Danh sách tài nguyên bị trùng.')
  const canonical = row.entries.map(entry => ({ path: entry.path, size: entry.size, sha256: entry.sha256 }))
  const digest = await sha256(new TextEncoder().encode(JSON.stringify(canonical)).buffer)
  if (digest !== row.version || PUBLIC_CACHE !== 'signbridge-public-assets-' + row.version) throw new Error('Ứng dụng có bản cập nhật mới. Hãy cập nhật và tải lại trang trước khi lưu tài nguyên.')
  return row
}
export async function downloadOfflineAssets(manifest: OfflineManifest, signal: AbortSignal, onProgress: (loaded: number, total: number) => void) {
  if (!('caches' in globalThis) || !crypto.subtle) throw new Error('Trình duyệt này chưa hỗ trợ lưu tài nguyên ngoại tuyến.')
  const total = manifest.entries.reduce((sum, entry) => sum + entry.size, 0)
  const temporary = PUBLIC_CACHE + '-download-' + crypto.randomUUID()
  const cache = await caches.open(temporary)
  let loaded = 0
  try {
    for (const entry of manifest.entries) {
      signal.throwIfAborted()
      const url = new URL(import.meta.env.BASE_URL + entry.path, location.origin).href
      const response = await fetch(url, { signal, credentials: 'omit', cache: 'no-store' })
      if (!response.ok) throw new Error('Chưa tải đủ tài nguyên. Hãy thử lại khi có mạng.')
      const bytes = await response.clone().arrayBuffer()
      if (bytes.byteLength !== entry.size || await sha256(bytes) !== entry.sha256) throw new Error('Tài nguyên không khớp phiên bản. Hãy cập nhật ứng dụng rồi tải lại.')
      await cache.put(url, response); loaded += entry.size; onProgress(loaded, total)
    }
    signal.throwIfAborted()
    const destination = await caches.open(PUBLIC_CACHE)
    for (const request of await cache.keys()) { const response = await cache.match(request); if (response) await destination.put(request, response) }
  } finally { await caches.delete(temporary) }
}
export async function offlineAssetsReady(manifest: OfflineManifest) {
  if (!('caches' in globalThis)) return false
  const cache = await caches.open(PUBLIC_CACHE)
  for (const entry of manifest.entries) {
    const response = await cache.match(new URL(import.meta.env.BASE_URL + entry.path, location.origin).href)
    if (!response) return false
    const bytes = await response.arrayBuffer()
    if (bytes.byteLength !== entry.size || await sha256(bytes) !== entry.sha256) return false
  }
  return true
}
export async function clearOfflineAssets() {
  if ('caches' in globalThis) for (const key of await caches.keys()) if (key.startsWith('signbridge-public-assets-')) await caches.delete(key)
}
