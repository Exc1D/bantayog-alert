import { recall, remember } from './remember'

/** A report they began, so that a call in the middle does not cost them the start of it. */
interface Draft {
  kind: string
  severity: string
  text: string
}
const EMPTY: Draft = { kind: '', severity: '', text: '' }
/** Older ones are about another emergency. */
const FRESH_MS = 10 * 60_000
const STORE = 'draft'

export function readDraft(): Draft {
  const saved = recall(STORE) as (Draft & { at: number }) | null
  if (!saved || Date.now() - saved.at > FRESH_MS) return EMPTY
  return { kind: saved.kind, severity: saved.severity, text: saved.text }
}
export const saveDraft = (draft: Draft) => {
  remember(STORE, { ...draft, at: Date.now() })
}
export const forgetDraft = () => {
  remember(STORE, null)
}
