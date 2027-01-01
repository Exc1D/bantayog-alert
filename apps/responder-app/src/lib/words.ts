import {
  CAMARINES_NORTE_MUNICIPALITIES,
  READY_ASKS,
  TEAM_WORDS,
  PEOPLE_POSITION_LABELS,
  REPORT_TYPES_IN_FILIPINO,
  VULNERABLE_GROUP_LABELS,
  type DispatchLifeSafety,
  type Pin,
  type TeamNews,
} from '@bantayog/shared-validators'
import type { Words } from './filipino'
import { currentLanguage, t, translated } from './language'
import type { Job, Stage } from '../data/job'
import type { Update } from '../data/outbox'

/** Every phrase the screens share, so one thing never has two names. */

const TYPES: Record<string, string> = {
  structural: 'Damaged building',
  security: 'Crime or disturbance',
  medical: 'Medical emergency',
  other: 'Emergency',
}

/** For the office, which reads English. */
export function englishType(type: string): string {
  const words = TYPES[type] ?? type.replaceAll('_', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
export const typeName = (type: string): string =>
  (currentLanguage() === 'fil' ? REPORT_TYPES_IN_FILIPINO[type] : undefined) ?? englishType(type)

export const placeName = ({ barangay, town }: Pick<Job, 'barangay' | 'town'>) =>
  [barangay, town].filter(Boolean).join(', ') || t('Place not known. Ask the office.')

const list = (words: string[]) =>
  words.length > 1
    ? `${words.slice(0, -1).join(', ')} ${t('and')} ${words.at(-1) ?? ''}`
    : (words[0] ?? '')

/** "People are trapped and hurt" */
export function dangerText({ trapped, injured }: Pick<DispatchLifeSafety, 'trapped' | 'injured'>) {
  if (trapped && injured) return t('People are trapped and hurt')
  if (trapped) return t('People are trapped')
  return injured ? t('People are hurt') : t('People may need help')
}

/** "4 people. Children and pregnant. On the roof" */
export function peopleText(people: DispatchLifeSafety): string {
  const { peopleNeedingHelp: count, vulnerableGroups = [], peoplePosition } = people
  return [
    count !== undefined && (count === 1 ? t('1 person') : t('{count} people', { count })),
    vulnerableGroups.length > 0 &&
      list(vulnerableGroups.map((g) => translated(VULNERABLE_GROUP_LABELS[g]))),
    peoplePosition && translated(PEOPLE_POSITION_LABELS[peoplePosition]),
  ]
    .filter(Boolean)
    .join('. ')
}

/** Said with every button that opens the way there. */
export const PIN_WARNING: Words = 'The pin may be wrong. Ask first.'
/** Right under the address, because the way there is one tap away. */
export const PIN_DOUBT: Record<Exclude<Pin, 'exact'>, Words> = {
  caller: 'The pin is the caller, not the people. Ask first.',
  town: 'The pin is only the middle of the town. Ask first.',
  disputed: 'Callers named different places. Ask first.',
}

const NEWS: Record<TeamNews, Words> = {
  trapped: 'People are trapped now',
  hurt: 'People are hurt now',
  taken_out: 'The report of people in danger was about another place',
  people: 'We know more about the people there',
  place: 'The place has changed',
  unsure: 'The pin may be wrong',
  landmark: 'We know more about the place',
}
export const newsText = (what: TeamNews[]) => what.map((one) => t(NEWS[one]))

const STAGE_NAMES: Record<Stage, Words> = {
  asked: 'Waiting for your answer',
  said_yes: 'You said yes',
  on_the_way: 'On the way',
  at_scene: 'At the scene',
  finished: 'You finished',
  said_no: 'You said no',
  stopped: 'You could not finish',
  called_off: 'Called off',
  someone_else: 'Someone else is going',
  too_late: 'The time to answer ran out',
}
export const stageName = (stage: Stage) => t(STAGE_NAMES[stage])

/** The ready questions are in both languages. What an office wrote itself stays as it is. */
export function askText(words: string): string {
  const ready = Object.values(READY_ASKS).find(({ en }) => en === words)
  return currentLanguage() === 'fil' && ready ? ready.fil : words
}

/** What is being told, as the responder would say it. */
export function updateText(update: Update): string {
  switch (update.kind) {
    case 'accept':
      return t("I'm going")
    case 'step':
      return update.to === 'on_scene' ? t("I'm here") : t('I left')
    case 'finish':
      return t('Finished: {how}', { how: translated(update.summary) })
    case 'decline':
      return t("I can't go: {why}", { why: translated(update.reason) })
    case 'stop':
      return t("I can't go on: {why}", { why: translated(update.reason) })
    case 'backup':
      return t('Send more help: {what}', { what: translated(update.reason) })
    case 'say':
      return translated(update.text)
    case 'answer':
      if (update.text === A_PHOTO) return t(A_PHOTO)
      // The answer first: where there is little room, the question is what may be cut off.
      return `${translated(update.text)} (${askText(update.words)})`
    case 'photo':
      return t(A_PHOTO)
    case 'camera':
      return update.on ? t('Camera on') : t('Camera off')
    case 'seen':
      return t('I saw the change')
    case 'sos':
      return t('SOS')
    case 'report':
      return t('I saw: {what}', { what: typeName(update.seen.reportType) })
    case 'duty':
      return update.duty === 'available'
        ? t("I'm ready")
        : t("I can't be sent: {why}", { why: translated(update.reason ?? '') })
  }
}

// Every choice is a whole answer: one tap, and nothing to write. They are typed, so
// that each one is also there in Filipino.

/** The caller is told these words, so they must make sense to both. */
export const FINISHES: Words[] = [
  'Everyone here was helped',
  'Taken to the hospital',
  'The danger is over',
  'Handed over to another team',
  'Nobody and nothing was found here',
]
export const ON_ANOTHER_JOB: Words = 'On another job'
export const CANNOT_GO: Words[] = ['Too far away', 'No vehicle', 'Not fit to work']
export const CANNOT_GO_ON: Words[] = [
  'The road is blocked',
  'Too dangerous',
  'Vehicle broke down',
  'Called to another job',
]
export const MORE_HELP: Words[] = [
  'Ambulance',
  'Firefighters',
  'Police',
  'Rescue boat or tools',
  'More people',
]
export const TO_SAY: Words[] = [
  'The road is blocked. We look for another way',
  'There are more people than we were told',
  'We cannot find the place',
  'It is worse here than reported',
]

/** Answers to the office. It reads them as they are, in English. */
export const CANT_TELL: Words = "I can't tell"
export const HOW_MANY: Words[] = ['Nobody', '1 to 5', '6 to 20', 'More than 20']
export const A_PHOTO: Words = 'A photo'

/** When the place moved after they got to the old one. */
export const TO_NEW_PLACE: Words = TEAM_WORDS.toNewPlace
export const AT_NEW_PLACE: Words = TEAM_WORDS.atNewPlace

const HOUR = 60
export function ago(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return t('just now')
  if (minutes < HOUR) return t('{n} min ago', { n: minutes })
  const hours = Math.floor(minutes / HOUR)
  if (hours < 24) return t('{n} h ago', { n: hours })
  const days = Math.floor(hours / 24)
  return days === 1 ? t('yesterday') : t('{n} days ago', { n: days })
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

export const townName = (id: string) =>
  CAMARINES_NORTE_MUNICIPALITIES.find((town) => town.id === id)?.label ?? id

/** "Leave your homes near the river" is an order only for the towns it was given to. */
export const townsText = (ids: string[]) =>
  ids.length === 0
    ? t('For the whole province')
    : t('For {towns}', { towns: ids.map(townName).join(', ') })
