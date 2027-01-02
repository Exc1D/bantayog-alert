import { useSyncExternalStore } from 'react'
import { talkOf, type TalkMessage } from '@bantayog/shared-validators'
import type { StatusHistoryEntry } from '../utils/tracking-timeline.js'
import { readFromPhone, saveToPhone } from './phone-store.js'

/**
 * What only the office can tell about one report. It stays on the phone with the
 * report, so that a question does not disappear when the signal does.
 */
export interface ReportStory {
  history: StatusHistoryEntry[]
  /** What the office and this person wrote, oldest first. */
  talk: TalkMessage[]
  /** When the office last read or wrote something. */
  officeSeenAt?: number
}

const storeOf = (publicRef: string) => `bantayog_story:${publicRef}`
const draftOf = (publicRef: string) => `bantayog_draft:${publicRef}`
const tryOf = (publicRef: string) => `bantayog_try:${publicRef}`

// The largest time a JS Date can hold; anything beyond renders "Invalid Date".
const MAX_DATE_MS = 8.64e15

function isDisplayableTime(at: unknown): at is number {
  return typeof at === 'number' && Number.isFinite(at) && Math.abs(at) <= MAX_DATE_MS
}

function historyOf(history: unknown): StatusHistoryEntry[] {
  if (!Array.isArray(history)) return []
  return history.filter(
    (entry): entry is StatusHistoryEntry =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as { status?: unknown }).status === 'string' &&
      isDisplayableTime((entry as { at?: unknown }).at),
  )
}

export function toStory(data: unknown): ReportStory {
  const { history, talk, officeSeenAt } = (data ?? {}) as Record<string, unknown>
  return {
    history: historyOf(history),
    talk: talkOf(talk).filter(({ at }) => isDisplayableTime(at)),
    ...(isDisplayableTime(officeSeenAt) && { officeSeenAt }),
  }
}

export const savedStory = (publicRef: string) => toStory(readFromPhone(storeOf(publicRef)))

const listeners = new Set<() => void>()
let version = 0

export function saveStory(publicRef: string, story: ReportStory): void {
  saveToPhone(storeOf(publicRef), story)
  version += 1
  listeners.forEach((listener) => {
    listener()
  })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** For a card that shows what is still to be answered: it must stop asking once they have. */
export const useSavedStories = () => useSyncExternalStore(subscribe, () => version)

/** Sent, but the server has not said that it arrived. Trying again keeps its name. */
export interface Tried {
  words: string
  id: string
  answers?: string
}

export function savedTry(publicRef: string): Tried | null {
  const tried = readFromPhone(tryOf(publicRef)) as Partial<Tried> | null
  return typeof tried?.words === 'string' && typeof tried.id === 'string'
    ? {
        ...{ words: tried.words, id: tried.id },
        ...(typeof tried.answers === 'string' && { answers: tried.answers }),
      }
    : null
}

export function saveTry(publicRef: string, tried: Tried | null): void {
  if (tried) saveToPhone(tryOf(publicRef), tried)
  else localStorage.removeItem(tryOf(publicRef))
}

/** Words that were not sent yet. */
export function savedDraft(publicRef: string): string {
  const draft = readFromPhone(draftOf(publicRef))
  return typeof draft === 'string' ? draft : ''
}

export function saveDraft(publicRef: string, words: string): void {
  if (words) saveToPhone(draftOf(publicRef), words)
  else localStorage.removeItem(draftOf(publicRef))
}

export function forgetStory(publicRef: string): void {
  localStorage.removeItem(storeOf(publicRef))
  saveDraft(publicRef, '')
  saveTry(publicRef, null)
}
