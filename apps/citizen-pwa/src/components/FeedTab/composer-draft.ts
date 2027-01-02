import type { SituationCondition } from '../../services/situation-updates.js'
import { MUNICIPALITY_LABELS } from '../SubmitReportForm/location-constants.js'
import { CONDITIONS } from './conditions.js'

const DRAFT_KEY = 'bantayog_situation_update_draft'
export const MAX_BODY = 500
export const MAX_BARANGAY = 80

export interface ComposerDraft {
  townId: string
  barangayLabel: string
  condition: SituationCondition | ''
  body: string
}

function isText(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength
}

function isOneOf<Id extends string>(
  value: unknown,
  options: Partial<Record<Id, unknown>>,
): value is '' | Id {
  return typeof value === 'string' && (value === '' || value in options)
}

function readDraft(value: unknown): ComposerDraft | null {
  if (!value || typeof value !== 'object') return null
  const { townId, barangayLabel, condition, body } = value as Record<string, unknown>
  if (!isOneOf(townId, MUNICIPALITY_LABELS) || !isOneOf(condition, CONDITIONS)) return null
  if (!isText(barangayLabel, MAX_BARANGAY) || !isText(body, MAX_BODY)) return null
  return { townId, barangayLabel, condition, body }
}

export function loadDraft(): ComposerDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    return raw ? readDraft(JSON.parse(raw)) : null
  } catch (err: unknown) {
    console.warn('Failed to load situation update draft', err)
    return null
  }
}

export function saveDraft(draft: ComposerDraft): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
  } catch (err: unknown) {
    console.warn('Failed to save situation update draft', err)
  }
}

export function forgetDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch (err: unknown) {
    console.warn('Failed to forget situation update draft', err)
  }
}
