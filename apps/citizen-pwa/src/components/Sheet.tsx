import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useFocusTrap } from '../hooks/useFocusTrap.js'
import { useLanguage } from '../hooks/useLanguage.js'

/** A question that slides up over the page. Tapping beside it, or Escape, closes it. */
export function Sheet({
  title,
  closeLabel,
  isUrgent = false,
  onClose,
  children,
}: {
  title: string
  closeLabel: string
  /** Something is lost if the person says yes. */
  isUrgent?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const { language } = useLanguage()
  const sheetRef = useRef<HTMLDivElement>(null)
  useFocusTrap(sheetRef, true)
  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [onClose])
  return createPortal(
    <div lang={language} className="fixed inset-0" style={{ zIndex: 9999 }}>
      <button
        type="button"
        className="absolute inset-0 h-full w-full border-0 bg-surface-900/60 p-0"
        onClick={onClose}
        aria-label={closeLabel}
      />
      <div
        ref={sheetRef}
        role={isUrgent ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby="sheet-title"
        className="absolute bottom-0 left-0 right-0 mx-auto max-h-[85svh] max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl
          animate-[reveal-slide-up_0.3s_cubic-bezier(0.32,0.72,0,1)_forwards]
          motion-reduce:animate-none motion-reduce:translate-y-0"
      >
        <div className="mx-auto mb-4 h-1 w-8 rounded-full bg-surface-300" />
        <h2
          id="sheet-title"
          className="m-0 font-display text-2xl font-extrabold leading-tight text-surface-900"
        >
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body,
  )
}
