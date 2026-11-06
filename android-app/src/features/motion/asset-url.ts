/** Prefer the BE's downloadable URL; raw assetUri may be a private storage key. */
export function motionAssetUrl(motion: { assetUrl?: unknown; assetUri?: unknown }): string {
  const value = typeof motion.assetUrl === 'string' && motion.assetUrl.trim() ? motion.assetUrl : motion.assetUri
  if (typeof value !== 'string' || !value.trim()) throw new Error('Chuyển động chưa có địa chỉ tài nguyên.')
  let url: URL
  try { url = new URL(value) } catch { throw new Error('Địa chỉ tài nguyên chuyển động không hợp lệ.') }
  if (url.username || url.password || !['https:', 'http:'].includes(url.protocol)) throw new Error('Địa chỉ tài nguyên chuyển động không được hỗ trợ.')
  if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Địa chỉ chuyển động cần sử dụng HTTPS.')
  return url.href
}
