import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronDown, Check } from 'lucide-react'
import './select-control.css'

export interface SelectControlOption {
  value: string
  label: string
  disabled?: boolean
}
interface SelectControlProps {
  id?: string
  label: string
  value: string
  options: readonly SelectControlOption[]
  onChange: (value: string) => void
  fullWidth?: boolean
  disabled?: boolean
  readOnlyWhenSingle?: boolean
}
export function SelectControl({
  id, label, value, options, onChange,
  fullWidth = false, disabled = false, readOnlyWhenSingle = false,
}: SelectControlProps) {
  const generatedId = useId()
  const triggerId = id ?? generatedId
  const listId = generatedId + '-list'
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLLIElement | null>>([])
  const searchRef = useRef({ text: '', time: 0 })
  const selectedIndex = options.findIndex(option => option.value === value)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(selectedIndex >= 0 ? selectedIndex : 0)
  const enabled = options.map((option, index) => option.disabled ? -1 : index).filter(index => index >= 0)
  const selected = options[selectedIndex]
  const blocked = disabled || enabled.length === 0
  const readOnly = readOnlyWhenSingle && options.length === 1

  useEffect(() => {
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])
  useEffect(() => {
    if (open) optionRefs.current[active]?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active])
  useEffect(() => { if (blocked) setOpen(false) }, [blocked])

  function show() {
    setActive(selectedIndex >= 0 && !options[selectedIndex]?.disabled ? selectedIndex : enabled[0] ?? 0)
    searchRef.current.text = ''
    setOpen(true)
  }
  function choose(index: number) {
    const option = options[index]
    if (!option || option.disabled || blocked) return
    onChange(option.value)
    setOpen(false)
    buttonRef.current?.focus()
  }
  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (blocked) return
    const key = event.key
    if (key === 'Tab') { setOpen(false); return }
    if (key === 'Escape') {
      if (open) { event.preventDefault(); event.stopPropagation(); setOpen(false) }
      return
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      if (open) choose(active)
      else show()
      return
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault()
      if (!open) { show(); return }
      const offset = key === 'ArrowDown' ? 1 : -1
      const current = enabled.indexOf(active)
      setActive(enabled[(current + offset + enabled.length) % enabled.length] ?? 0)
      return
    }
    if (key === 'Home' || key === 'End') {
      event.preventDefault()
      setOpen(true)
      setActive(key === 'Home' ? enabled[0] ?? 0 : enabled[enabled.length - 1] ?? 0)
      return
    }
    if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      const now = Date.now()
      searchRef.current.text = (now - searchRef.current.time > 700 ? '' : searchRef.current.text) + key.toLocaleLowerCase('vi-VN')
      searchRef.current.time = now
      const match = enabled.find(index => options[index]?.label.toLocaleLowerCase('vi-VN').startsWith(searchRef.current.text))
      if (match !== undefined) { setOpen(true); setActive(match) }
    }
  }
  return (
    <div ref={rootRef} className={'select-control' + (fullWidth ? ' select-control--full' : '')}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false) }}>
      {readOnly ? (
        <div id={triggerId} className="select-control__static" role="group" aria-label={label}>
          {selected?.label ?? options[0]?.label}
        </div>
      ) : (
        <button ref={buttonRef} id={triggerId} type="button" role="combobox"
          aria-label={label} aria-expanded={open && !blocked} aria-controls={listId}
          aria-haspopup="listbox"
          aria-activedescendant={open && !blocked ? listId + '-' + active : undefined}
          disabled={blocked} className="select-control__trigger"
          onKeyDown={keyDown} onClick={() => open ? setOpen(false) : show()}>
          <span>{selected?.label ?? 'Chọn một mục'}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}
      {open && !blocked && !readOnly && (
        <ul id={listId} role="listbox" aria-label={label} className="select-control__list">
          {options.map((option, index) => (
            <li key={option.value} id={listId + '-' + index} role="option"
              ref={element => { optionRefs.current[index] = element }}
              aria-selected={option.value === value} aria-disabled={option.disabled || undefined}
              className={'select-control__option' + (index === active ? ' is-active' : '')}
              onPointerDown={event => event.preventDefault()}
              onPointerMove={() => { if (!option.disabled) setActive(index) }}
              onClick={() => choose(index)}>
              <span>{option.label}</span>
              {option.value === value && <Check size={16} aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
