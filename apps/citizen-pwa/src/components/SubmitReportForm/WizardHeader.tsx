import { ArrowLeft } from 'lucide-react'

const STEPS = [1, 2, 3] as const

/** The report wizard's top bar and progress dots, shared by all three steps. */
export function WizardHeader({
  title,
  step,
  onBack,
}: {
  title: string
  step: (typeof STEPS)[number]
  onBack: () => void
}) {
  return (
    <>
      <div className="sticky top-0 z-nav bg-surface-100/90 border-b border-surface-200 px-4 py-3 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Go back"
          className="w-11 h-11 flex items-center justify-center rounded-full active:bg-surface-200 transition-colors"
        >
          <ArrowLeft size={24} className="text-surface-700" />
        </button>
        <h1 className="text-lg font-semibold text-surface-900 flex-1">{title}</h1>
        <span className="text-sm font-medium text-surface-400">Step {step} of 3</span>
      </div>

      <div className="flex items-center gap-2 px-5 pt-4 pb-2">
        {STEPS.map((n) => {
          const isCompleted = step > n
          const isCurrent = step === n
          return (
            <div key={n} className="flex-1 flex items-center gap-2">
              <div
                className={`h-2 flex-1 rounded-full transition-colors duration-300 ${
                  isCompleted || isCurrent ? 'bg-brand-500' : 'bg-surface-200'
                } ${isCurrent ? 'motion-safe:animate-pulse' : ''}`}
              />
            </div>
          )
        })}
      </div>
    </>
  )
}
