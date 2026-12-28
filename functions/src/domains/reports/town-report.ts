import type { DocumentData, DocumentSnapshot } from 'firebase-admin/firestore'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { coversTown, type AdminClaims } from '../dispatches/dispatch-scope.js'

/** The report, for an admin of its town or of the province. Anyone else is refused. */
export function reportInTown(snap: DocumentSnapshot, claims: AdminClaims): DocumentData {
  const report = snap.data()
  if (!report) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Report not found')
  if (!coversTown(claims, report.municipalityId)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Report not in your municipality')
  }
  return report
}
