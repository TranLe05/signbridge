import { previewIsMirrored } from './camera-preview'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { SignToTextCameraPage } from './pages/SignToTextCameraPage'
describe('front camera preview', () => {
  it('uses the actual video class, mirrors the front preview and exposes the mirror control', () => {
    const html = renderToStaticMarkup(<MemoryRouter><SignToTextCameraPage offlineMode /></MemoryRouter>)
    expect(html).toContain('class="camera-video"')
    expect(html).toContain('data-mirrored="true"')
    expect(html).toContain('transform:scaleX(-1)')
    expect(html).toContain('aria-label="Tắt chế độ gương"')
    expect(html).toContain('nhận diện tự khởi động')
  })
})

it('mirrors the front camera only by default and honors an explicit preview override', () => {
  expect(previewIsMirrored('user', null)).toBe(true)
  expect(previewIsMirrored('environment', null)).toBe(false)
  expect(previewIsMirrored('user', false)).toBe(false)
  expect(previewIsMirrored('environment', true)).toBe(true)
})
