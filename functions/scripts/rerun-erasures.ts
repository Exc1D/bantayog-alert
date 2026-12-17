#!/usr/bin/env tsx
/**
 * One-off: finish erasure requests that were marked "completed" before the
 * erasure sweep could find a citizen's reports (fixed in #378). Those runs
 * deleted only the Auth account and left the reporter's phone number, exact
 * location, contacts, raw submissions and photos behind.
 *
 * For each completed request not yet re-run it runs steps 1–5 of the erasure
 * again (eraseCitizenData). It never touches Auth: the accounts are already gone.
 * The request stays "completed" and gains dataRerunAt / dataRerunReportCount.
 *
 * Dry run by default; nothing is written without --apply.
 *
 * Usage (uses Application Default Credentials; run against staging first):
 *   pnpm exec tsx functions/scripts/rerun-erasures.ts \
 *     --project <project-id> --bucket <storage-bucket> [--apply]
 */

import { fileURLToPath } from 'node:url'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { getStorage, type Storage } from 'firebase-admin/storage'
import { eraseCitizenData } from '../src/domains/erasure/erasure-sweep.js'

export interface RerunErasuresInput {
  db: Firestore
  storage: Storage
  apply: boolean
  now?: () => number
  writeLine?: (line: string) => void
}

export interface RerunRequestResult {
  requestId: string
  leftoverReports: number
  leftoverInboxCopies: number
  outcome: 'dry_run' | 'erased' | 'nothing_left' | 'held' | 'failed'
  error?: string
}

export interface RerunErasuresSummary {
  checked: number
  withLeftovers: number
  erased: number
  skippedHeld: number
  failed: number
  requests: RerunRequestResult[]
}

async function countLeftovers(db: Firestore, citizenUid: string) {
  // A handful of docs per citizen; a plain read keeps this testable on the emulator.
  const [reports, inbox] = await Promise.all([
    db.collection('report_private').where('reporterUid', '==', citizenUid).get(),
    db.collection('report_inbox').where('reporterUid', '==', citizenUid).get(),
  ])
  return { leftoverReports: reports.size, leftoverInboxCopies: inbox.size }
}

async function rerunOne(
  input: RerunErasuresInput,
  ref: FirebaseFirestore.DocumentReference,
  citizenUid: string,
  previousReportIds: unknown,
): Promise<number> {
  const now = input.now ?? (() => Date.now())
  // The old run saved an empty reportIds list: null makes step 1 look again,
  // and a null checkpoint runs every step.
  await ref.update({
    previousReportIds: previousReportIds ?? null,
    reportIds: null,
    checkpoint: null,
  })
  const reportCount = await eraseCitizenData(input, citizenUid, ref.id)
  await ref.update({ dataRerunAt: now(), dataRerunReportCount: reportCount })
  return reportCount
}

export async function rerunErasures(input: RerunErasuresInput): Promise<RerunErasuresSummary> {
  const writeLine = input.writeLine ?? console.log
  const snap = await input.db
    .collection('erasure_requests')
    .where('status', '==', 'completed')
    .get()
  const pending = snap.docs.filter((d) => d.get('dataRerunAt') === undefined)

  const summary: RerunErasuresSummary = {
    checked: pending.length,
    withLeftovers: 0,
    erased: 0,
    skippedHeld: 0,
    failed: 0,
    requests: [],
  }
  for (const doc of pending) {
    const result = await handleRequest(input, doc)
    if (result.leftoverReports + result.leftoverInboxCopies > 0) summary.withLeftovers++
    if (result.outcome === 'held') summary.skippedHeld++
    if (result.outcome === 'erased' || result.outcome === 'nothing_left') summary.erased++
    if (result.outcome === 'failed') summary.failed++
    summary.requests.push(result)
    writeLine(JSON.stringify(result))
  }

  writeLine(
    JSON.stringify({ ...summary, requests: undefined, mode: input.apply ? 'apply' : 'dry_run' }),
  )
  return summary
}

async function handleRequest(
  input: RerunErasuresInput,
  doc: FirebaseFirestore.QueryDocumentSnapshot,
): Promise<RerunRequestResult> {
  const citizenUid = doc.get('citizenUid') as string
  const counts = await countLeftovers(input.db, citizenUid)
  const result: RerunRequestResult = { requestId: doc.id, ...counts, outcome: 'dry_run' }
  if (doc.get('legalHold') === true) return { ...result, outcome: 'held' }
  if (!input.apply) return result
  try {
    // Run even with no leftovers found: photos and staged uploads are not counted.
    await rerunOne(input, doc.ref, citizenUid, doc.get('reportIds'))
    const hasLeftovers = counts.leftoverReports + counts.leftoverInboxCopies > 0
    return { ...result, outcome: hasLeftovers ? 'erased' : 'nothing_left' }
  } catch (err: unknown) {
    return { ...result, outcome: 'failed', error: err instanceof Error ? err.message : String(err) }
  }
}

function readFlag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

async function main(args: string[]): Promise<void> {
  const projectId = readFlag(args, '--project')
  const storageBucket = readFlag(args, '--bucket')
  if (!projectId || !storageBucket) {
    console.error('Usage: rerun-erasures.ts --project <project-id> --bucket <bucket> [--apply]')
    process.exitCode = 2
    return
  }
  initializeApp({ projectId, storageBucket })
  const summary = await rerunErasures({
    db: getFirestore(),
    storage: getStorage(),
    apply: args.includes('--apply'),
  })
  if (summary.failed > 0) process.exitCode = 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2))
}
