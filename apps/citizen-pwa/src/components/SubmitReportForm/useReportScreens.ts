import { useLocation, useNavigate } from 'react-router-dom'

export type WizardStep = 1 | 2 | 3

/** The answer tapped on the "Someone trapped or hurt?" card that opened the fast report. */
export type FastReportPreset = 'trapped' | 'injured'

type Screen = { step: 2 | 3 } | { fast: FastReportPreset } | { edit: 1 | 2 }

function readPreset(value: unknown): FastReportPreset | null {
  return value === 'trapped' || value === 'injured' ? value : null
}

/** Null on the screen that opened the report: nothing is stacked on it yet. */
function readScreen(state: unknown): Screen | null {
  const { step, fast, edit } = (state ?? {}) as { step?: unknown; fast?: unknown; edit?: unknown }
  if (step === 2 || step === 3) return { step }
  if (edit === 1 || edit === 2) return { edit }
  const preset = readPreset(fast)
  return preset ? { fast: preset } : null
}

/**
 * Each report screen is an entry in the phone's history, so the phone's own
 * Back button goes back one question instead of throwing the report away.
 */
export function useReportScreens(linkedNeed: string | null) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const screen = readScreen(state)
  const editing = screen && 'edit' in screen ? screen.edit : null
  // An answer being changed lies on top of the check page: Back returns there.
  const step: WizardStep = editing ? 3 : screen && 'step' in screen ? screen.step : 1
  const depth = screen && 'fast' in screen ? 1 : step - 1

  async function open(next: Screen): Promise<void> {
    await navigate('.', { state: next })
  }

  function goBack(screens: number): void {
    if (screens > 0) void navigate(-screens)
  }

  return {
    step,
    editing,
    fastPreset: screen ? ('fast' in screen ? screen.fast : null) : readPreset(linkedNeed),
    /** True on the screen that opened the report: Back leaves it. */
    isFirst: depth === 0,
    hasHistory: screen !== null,
    open,
    goBack: () => {
      goBack(1)
    },
    goToStep: (next: WizardStep) => {
      if (next < step) goBack(step - next)
      else if (next > step && next !== 1) void open({ step: next })
    },
    /** After sending, Back must not walk through the finished form. */
    goToStart: () => {
      goBack(depth)
    },
  }
}
