import type { Heard } from '../services/callables'

interface Step {
  words: string
  step: 'accepted' | 'en_route' | 'on_scene'
  /** Only from here is it news. */
  from: readonly string[]
  now: string
}
const ASKED = ['pending', 'escalated']
const GOING = [...ASKED, 'accepted', 'acknowledged']
const STEPS: readonly Step[] = [
  { words: 'We are going', step: 'accepted', from: ASKED, now: 'is going' },
  { words: 'We are on the way', step: 'en_route', from: GOING, now: 'is on the way' },
  { words: 'We are here', step: 'on_scene', from: [...GOING, 'en_route'], now: 'is at the scene' },
]

/** Only what is news. A team never goes back a step. */
export const stepsAhead = (status: string) => STEPS.filter(({ from }) => from.includes(status))

/** What the office reads after it wrote something down for a team. */
export function writtenDown(name: string, heard: Heard): string {
  if ('text' in heard) return `Written down for ${name}: “${heard.text}”`
  if ('needs' in heard) return `${name} needs: ${heard.needs}. Send another team.`
  const now = STEPS.find(({ step }) => step === heard.step)?.now ?? 'is done'
  return `Written down: ${name} ${now}.`
}
