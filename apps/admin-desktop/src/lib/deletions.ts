import { toMillis } from './incidents'

/** Somebody who asked to have everything about them deleted. */
export interface Deletion {
  id: string
  citizenUid: string
  askedAt: number
  /** Waiting for a decision, decided and not done yet, or stuck. Null: it is over. */
  state: 'waiting' | 'deleting' | 'stuck' | null
  isKept: boolean
  keptWhy: string
}

const STATES: Record<string, Deletion['state']> = {
  pending_review: 'waiting',
  approved_pending_anonymization: 'deleting',
  executing: 'deleting',
  dead_lettered: 'stuck',
}

/** The only ones worth reading: the others are over. */
export const OPEN_DELETIONS = Object.keys(STATES)

const text = (value: unknown) => (typeof value === 'string' ? value : '')

export const toDeletion = (id: string, data: Record<string, unknown>): Deletion => ({
  id,
  citizenUid: text(data.citizenUid),
  askedAt: toMillis(data.requestedAt),
  state: STATES[text(data.status)] ?? null,
  isKept: data.legalHold === true,
  keptWhy: data.legalHold === true ? text(data.legalHoldReason) : '',
})
