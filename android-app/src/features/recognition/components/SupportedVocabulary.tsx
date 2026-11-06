import { useEffect, useState } from 'react'
export function SupportedVocabulary() {
  const [open, setOpen] = useState(false)
  const [names, setNames] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void fetch(`${import.meta.env.BASE_URL}models/signtext/meta.json`, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error()
      const data = await response.json()
      if (!Array.isArray(data.names) || !data.names.every((name: unknown) => typeof name === 'string')) throw new Error()
      if (!controller.signal.aborted) setNames(data.names)
    }).catch(() => { if (!controller.signal.aborted) setError('Chưa tải được danh sách từ mô hình.') })
    return () => controller.abort()
  }, [open])
  return <details className="quick-suggestions" onToggle={e => setOpen(e.currentTarget.open)}><summary>Các từ hiện có thể nhận diện{names.length ? ` (${names.length})` : ''}</summary><p>Mô hình chưa nhận diện mọi từ hoặc câu liên tục. Hãy thử các từ trong danh sách, giữ rõ tay và chọn nền ít nhiễu.</p>{error && <p role="status">{error}</p>}{open && <><label>Tìm từ được hỗ trợ<input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label><ul>{names.filter(name => name.toLocaleLowerCase('vi-VN').includes(query.trim().toLocaleLowerCase('vi-VN'))).map(name => <li key={name}>{name}</li>)}</ul></>}</details>
}
