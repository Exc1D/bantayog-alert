import type { MessageKey } from '../utils/translations.js'

/** Which element answers each "what is still missing" hint. */
const ASKED_AT: Partial<Record<MessageKey, string>> = {
  'step1.missingPeople': 'ask-people',
  'step1.missingWords': 'ask-words',
  'fast.missingWho': 'ask-people',
  'fast.missingWhere': 'ask-place',
  'place.missingChoice': 'ask-place',
  'place.finding': 'ask-place',
  'place.missingTown': 'ask-town',
  'contact.missingPhone': 'ask-phone',
  'contact.badPhone': 'ask-phone',
  'consent.missing': 'ask-consent',
  'feed.composer.missingCondition': 'ask-condition',
  'feed.composer.missingMunicipality': 'ask-post-town',
  'feed.composer.missingBody': 'ask-post-words',
}

const RING = { outline: '3px solid #C21F1F', outlineOffset: '6px', borderRadius: '16px' }

/** Brings the unanswered question into view, ready to answer, with a red ring for a moment. */
export function pointToMissing(hint: MessageKey): void {
  const question = document.getElementById(ASKED_AT[hint] ?? '')
  if (!question) return
  const field = question.querySelector<HTMLElement>('input, select, textarea, button')
  field?.focus({ preventScroll: true })
  question.scrollIntoView({ block: 'center' })
  question.animate([RING, RING], { duration: 2000 })
}
