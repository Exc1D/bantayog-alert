import type { Firestore, Transaction } from 'firebase-admin/firestore'
import type { TeamNews } from '@bantayog/shared-validators'
import type { KnownPlace } from './joined-reports.js'

/** Something that happened to an incident besides a status change, for its history. */
export function writeReportEvent(
  tx: Transaction,
  db: Firestore,
  event: {
    eventType:
      | 'agency_asked'
      | 'agency_declined'
      | 'agency_withdrawn'
      | 'agency_answer_handled'
      | 'separated'
      | 'separated_from'
      | 'place_joined'
      | 'place_chosen'
      | 'place_kept'
      | 'place_set'
      | 'landmark_set'
      | 'place_put_back'
      | 'facts_corrected'
      | 'number_set'
      | 'number_taken_out'
      | 'near_asked'
      | 'near_answered'
      | 'citizen_called'
      | 'said_needs_help'
      | 'said_no_help'
      | 'said_not_known'
      | 'did_not_pick_up'
      | 'said_by_mistake'
      | 'province_asked'
      | 'province_ask_withdrawn'
      | 'province_helps'
      | 'province_cannot'
      | 'province_stood_down'
    reportId: string
    actor: string
    at: number
    agencyId?: string
    /** Who was asked to look, although nobody sent them there. */
    responderUid?: string
    reason?: string
    /** How the place was before, so that it can be put back. */
    before?: KnownPlace
    movedKm?: number
    /** What it changed for the people who are going there. */
    news?: TeamNews[]
  },
): string {
  const ref = db.collection('report_events').doc()
  tx.set(ref, { eventId: ref.id, ...event, schemaVersion: 1 })
  return ref.id
}
