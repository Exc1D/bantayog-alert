import { useEffect, useRef } from 'react'

const FOCUSABLE =
  'button, [href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * Keeps the keyboard inside an open window, closes it on Escape, and hands the
 * focus back to whatever opened it. Put the ref on the window itself.
 */
export function useFocusTrap(onEscape: () => void) {
  const box = useRef<HTMLDivElement>(null)
  const escape = useRef(onEscape)
  useEffect(() => {
    escape.current = onEscape
  })

  useEffect(() => {
    const opener = document.activeElement
    const inside = () =>
      [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter(
        (el) => !el.hasAttribute('disabled'),
      )
    // A field first, so typing works at once. The close button comes before it.
    const field = box.current?.querySelector<HTMLElement>('input, select, textarea')
    ;(field ?? inside()[0])?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        escape.current()
      }
      if (e.key !== 'Tab') return
      const items = inside()
      const active = document.activeElement
      const leaving = active === (e.shiftKey ? items[0] : items.at(-1))
      if (leaving || !box.current?.contains(active)) {
        e.preventDefault()
        ;(e.shiftKey ? items.at(-1) : items[0])?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  return box
}
