import { recall, remember } from './remember'

/** A report they began, so that a call in the middle does not cost them the start of it. */
interface Draft {
  kind: string
  severity: string
  text: string
  /** The photo itself is in data/photos.ts. */
  photoUploadId?: string | undefined
}
const EMPTY: Draft = { kind: '', severity: '', text: '' }
/** Older ones are about another emergency. */
const FRESH_MS = 10 * 60_000
const STORE = 'draft'
const WORDS = 'words'

/** What they were typing for the office when a call or news took the screen. */
export function readWords(about: string): string | null {
  const saved = recall(WORDS) as { about: string; text: string; at: number } | null
  const isTheirs = saved?.about === about && Date.now() - saved.at <= FRESH_MS
  return isTheirs && saved.text ? saved.text : null
}
export const saveWords = (about: string, text: string) => {
  remember(WORDS, { about, text, at: Date.now() })
}
export const forgetWords = () => {
  remember(WORDS, null)
}

export function readDraft(): Draft {
  const saved = recall(STORE) as (Draft & { at: number }) | null
  if (!saved || Date.now() - saved.at > FRESH_MS) return EMPTY
  const { at: _, ...draft } = saved
  return draft
}
export const saveDraft = (draft: Draft) => {
  remember(STORE, { ...draft, at: Date.now() })
}
export const forgetDraft = () => {
  remember(STORE, null)
}
