import {
  PEOPLE_POSITION_LABELS,
  VULNERABLE_GROUP_LABELS,
  type DispatchLifeSafety,
  type Pin,
  type TeamNews,
} from '@bantayog/shared-validators'
import type { Job, Stage } from '../data/job'
import type { Update } from '../data/outbox'

/** Every phrase the screens share, so one thing never has two names. */

const TYPES: Record<string, string> = {
  structural: 'Damaged building',
  security: 'Crime or disturbance',
  medical: 'Medical emergency',
  other: 'Emergency',
}

export function typeName(type: string): string {
  const words = TYPES[type] ?? type.replaceAll('_', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export const placeName = ({ barangay, town }: Pick<Job, 'barangay' | 'town'>) =>
  [barangay, town].filter(Boolean).join(', ') || 'Place not known. Ask the office.'

const list = (words: string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}` : (words[0] ?? '')

/** "People are trapped and hurt" */
export function dangerText({ trapped, injured }: Pick<DispatchLifeSafety, 'trapped' | 'injured'>) {
  const how = [trapped && 'trapped', injured && 'hurt'].filter((word) => word !== false)
  return how.length > 0 ? `People are ${list(how)}` : 'People may need help'
}

/** "4 people. Children and pregnant. On the roof" */
export function peopleText(people: DispatchLifeSafety): string {
  const { peopleNeedingHelp: count, vulnerableGroups = [], peoplePosition } = people
  return [
    count !== undefined && (count === 1 ? '1 person' : `${String(count)} people`),
    vulnerableGroups.length > 0 && list(vulnerableGroups.map((g) => VULNERABLE_GROUP_LABELS[g])),
    peoplePosition && PEOPLE_POSITION_LABELS[peoplePosition],
  ]
    .filter(Boolean)
    .join('. ')
}

export const PIN_DOUBT: Record<Exclude<Pin, 'exact'>, string> = {
  caller: 'The pin shows the caller, not the people.',
  town: 'The pin shows only the middle of the town.',
  disputed: 'Callers named different places.',
}

const NEWS: Record<TeamNews, string> = {
  trapped: 'People are trapped now',
  hurt: 'People are hurt now',
  taken_out: 'The report of people in danger was about another place',
  people: 'We know more about the people there',
  place: 'The place has changed',
  unsure: 'The pin may be wrong',
  landmark: 'We know more about the place',
}
export const newsText = (what: TeamNews[]) => what.map((one) => NEWS[one])

export const STAGE_NAME: Record<Stage, string> = {
  asked: 'Waiting for your answer',
  said_yes: 'You said yes',
  on_the_way: 'You are on the way',
  at_scene: 'You are at the scene',
  finished: 'You finished',
  said_no: 'You said no',
  stopped: 'You could not finish',
  called_off: 'Called off',
  someone_else: 'Someone else is going',
  too_late: 'The time to answer ran out',
}

/** What is being told, as the responder would say it. */
export function updateText(update: Update): string {
  switch (update.kind) {
    case 'accept':
      return "I'm going"
    case 'step':
      return update.to === 'on_scene' ? "I'm here" : 'I left'
    case 'finish':
      return `Finished: ${update.summary}`
    case 'decline':
      return `I can't go: ${update.reason}`
    case 'stop':
      return `I can't go on: ${update.reason}`
    case 'backup':
      return `Send more help: ${update.reason}`
    case 'say':
      return update.text
    case 'sos':
      return 'SOS'
    case 'report':
      return `I saw: ${typeName(update.seen.reportType)}`
  }
}

// Every choice is a whole answer: one tap, and nothing to write.

/** The caller is told these words, so they must make sense to both. */
export const FINISHES = [
  'Everyone here was helped',
  'Taken to the hospital',
  'The danger is over',
  'Handed over to another team',
  'Nobody and nothing was found here',
]
export const CANNOT_GO = ['On another job', 'Too far away', 'No vehicle', 'Not fit to work']
export const CANNOT_GO_ON = [
  'The road is blocked',
  'Too dangerous',
  'Vehicle broke down',
  'Called to another job',
]
export const MORE_HELP = [
  'Ambulance',
  'Firefighters',
  'Police',
  'Rescue boat or tools',
  'More people',
]
export const TO_SAY = [
  'The road is blocked. We look for another way',
  'There are more people than we were told',
  'We cannot find the place',
  'It is worse here than reported',
]

const HOUR = 60
export function ago(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < HOUR) return `${String(minutes)} min ago`
  const hours = Math.floor(minutes / HOUR)
  if (hours < 24) return `${String(hours)} h ago`
  const days = Math.floor(hours / 24)
  return days === 1 ? 'yesterday' : `${String(days)} days ago`
}

export const clock = (at: number) =>
  new Date(at).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })

export const distance = (km: number) =>
  km < 1
    ? `${String(Math.max(1, Math.round(km * 10)) * 100)} m`
    : `${km.toFixed(km < 10 ? 1 : 0)} km`

export function timeLeft(until: number, now: number): string {
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`
}
