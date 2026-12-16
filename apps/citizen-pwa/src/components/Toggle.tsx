import { useReducedMotion } from '../hooks/useReducedMotion'
import { useHaptics } from '../lib/haptics'

interface ToggleProps {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}

export function Toggle({ checked, onChange, label, disabled = false }: ToggleProps) {
  const reducedMotion = useReducedMotion()
  const haptics = useHaptics()

  const handleClick = () => {
    if (disabled) return
    haptics.light()
    onChange(!checked)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (!disabled) {
        haptics.light()
        onChange(!checked)
      }
    }
  }

  // The button is the 44px touch target (spec §9.8); the visible track
  // inside it keeps its compact 40x24 size.
  const buttonClasses = [
    'w-11 h-11 flex items-center justify-center rounded-full border-none p-0 bg-transparent flex-shrink-0 outline-offset-2',
    disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
  ].join(' ')

  const trackClasses = [
    'relative w-10 h-6 rounded-full',
    checked ? 'bg-brand-500' : 'bg-surface-300',
    reducedMotion ? '' : 'transition-colors duration-200',
  ].join(' ')

  const thumbClasses = [
    'absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm',
    checked ? 'translate-x-4' : 'translate-x-0',
    reducedMotion ? '' : 'transition-transform duration-200',
  ].join(' ')

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        className={buttonClasses}
      >
        <span className={trackClasses}>
          <span className={thumbClasses} />
        </span>
      </button>
    </div>
  )
}
