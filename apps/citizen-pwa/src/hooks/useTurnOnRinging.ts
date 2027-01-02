import { useState } from 'react'
import { turnOnRinging, useRinging } from '../lib/ringing.js'
import type { MessageKey } from '../utils/translations.js'

type State = 'idle' | 'busy' | Awaited<ReturnType<typeof turnOnRinging>>

/** Their own yes is missing, or the line. Blaming the signal for both sends them the wrong way. */
const WHY_NOT: Partial<Record<State, MessageKey>> = {
  notAllowed: 'ring.notAllowed',
  failed: 'ring.failed',
}

const BUSY = { ask: 'ring.tapAllow', off: 'ring.asking' } as const

export function useTurnOnRinging() {
  const ringing = useRinging()
  const [state, setState] = useState<State>('idle')
  return {
    ringing,
    isBusy: state === 'busy',
    isDone: state === 'on',
    hasTried: state !== 'idle',
    whyNot: WHY_NOT[state],
    /** What happens now. The phone asks in its own window, maybe in another language. */
    busyWords: BUSY[ringing === 'ask' ? 'ask' : 'off'],
    turnOn: async () => {
      setState('busy')
      setState(await turnOnRinging())
    },
  }
}

export type TurningOn = ReturnType<typeof useTurnOnRinging>
