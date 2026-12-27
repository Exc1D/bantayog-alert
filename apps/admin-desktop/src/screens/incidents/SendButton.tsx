import { Siren } from 'lucide-react'
import { Button } from '../../ui/ui'

/** Stays in view however long the page is: sending must never need a scroll. */
export function SendButton({
  label,
  busy,
  paused,
  disabled = false,
  onSend,
}: {
  /** Empty while nobody is chosen. */
  label: string
  busy: boolean
  paused: boolean
  disabled?: boolean
  onSend: () => void
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-1 bg-base px-1 py-2">
      <Button
        look="act"
        big
        className="w-full shadow-lg"
        busy={busy}
        paused={paused}
        disabled={disabled || !label}
        onClick={onSend}
      >
        <Siren size={20} aria-hidden="true" />
        {label || 'Choose who goes'}
      </Button>
    </div>
  )
}
