import type { Draft } from './draft-store'
import type { StoredReport } from './localForageReports'
import type { SubmitCitizenReportInput, SubmitCitizenReportResult } from './callables'
import { pickRescueDetails } from './rescue-details'

/**
 * The citizen outbox: the ONE place that sends a saved draft to the server.
 *
 * Why this exists: the queued screen promises "the moment signal returns,
 * we'll forward it". The submission screen's retry loop dies when the citizen
 * closes that screen, so this outbox is drained app-wide (on start, when the
 * browser reports online, when the app returns to the foreground, and on a
 * timer). Both the submission screen and the background drainer call
 * sendDraft(), which dedupes concurrent sends of the same draft.
 *
 * Safety: submitCitizenReport is idempotent on (uid, idempotencyKey), and the
 * photo uploadId is persisted on the draft so every retry sends a
 * byte-identical payload (a fresh uploadId would trip the server's
 * ALREADY_EXISTS_DIFFERENT_PAYLOAD guard).
 *
 * The report goes first, the photo after: on a weak signal a photo can take
 * minutes, and someone who is trapped should not wait on it. The report names
 * the photo's upload ID; the server attaches the photo whenever it lands.
 */

/** Server rejections (not network failures) allowed before we stop retrying. */
export const MAX_REJECTIONS = 3
const SUBMIT_TIMEOUT_MS = 15_000

export type SendOutcome =
  | { kind: 'sent'; publicRef: string }
  /** Network is the problem: draft stays queued, no retry is burned. */
  | { kind: 'transient' }
  /** Server said no. Counts toward MAX_REJECTIONS. */
  | { kind: 'rejected'; retryCount: number }
  /** Auth / App Check broken: retrying will not help. */
  | { kind: 'fatal' }
  /** Draft is gone (expired or cleared) and was not sent in this session. */
  | { kind: 'missing' }

export type SubmitErrorClass = 'transient' | 'rejected' | 'fatal'

/**
 * Thrown by a dependency (e.g. the photo upload) for a failure that says
 * nothing about the report itself: a 5xx, a rate limit, a stalled request.
 * Classified transient so it never burns one of the MAX_REJECTIONS retries.
 */
export class TransientSendError extends Error {
  override name = 'TransientSendError'
}

function errorCode(err: unknown): string | undefined {
  if (err !== null && typeof err === 'object' && 'code' in err) return String(err.code)
  return undefined
}

export function classifySubmitError(err: unknown): SubmitErrorClass {
  if (err instanceof TransientSendError) return 'transient'
  const code = errorCode(err)
  const message = err instanceof Error ? err.message : ''

  if (code === 'auth/network-request-failed') return 'transient'
  // The Functions SDK reports a failed fetch (no signal, captive portal, DNS)
  // as `functions/internal` with HTTP status 0. A real server 500 says [500].
  if (code === 'functions/internal' && (message === 'internal' || message.endsWith('[0]'))) {
    return 'transient'
  }
  if (
    code === 'functions/unavailable' ||
    code === 'functions/deadline-exceeded' ||
    code === 'functions/resource-exhausted'
  ) {
    return 'transient'
  }
  if (code?.startsWith('auth/') || code?.startsWith('appCheck/')) return 'fatal'

  const lower = message.toLowerCase()
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    // Safari's whole fetch-failure message. Exact, because "photo upload
    // failed: 403" contains it too and must count as a refusal.
    lower === 'load failed' ||
    lower.includes('net::') ||
    lower === 'timeout'
  ) {
    return 'transient'
  }
  return 'rejected'
}

type LoadedDraft = { draft: Draft; photoBlob?: Blob } | { draft: Draft; smsFallbackSentAt: number }

export interface OutboxDeps {
  store: {
    load(id: string): Promise<LoadedDraft | null>
    save(draft: Draft): Promise<void>
    clear(id: string): Promise<void>
    list(): Promise<Draft[]>
  }
  ensureSignedIn(): Promise<string>
  submitCitizenReport(input: SubmitCitizenReportInput): Promise<SubmitCitizenReportResult>
  /** A fresh upload ID for a photo (crypto.randomUUID in the app). */
  newUploadId(): string
  /** Uploads the photo under an upload ID the report already named. */
  uploadPhoto(blob: Blob, uploadId: string): Promise<void>
  saveReport(report: Omit<StoredReport, 'reportId'>): Promise<void>
  onSent?(publicRef: string): void
  timeoutMs?: number
  /**
   * Runs one draft's send exclusively across tabs (Web Locks in the app).
   * Without it two open tabs can send the same draft: each uploads its own
   * photo, the second payload no longer matches, and the server rejects it.
   */
  withLock?<T>(name: string, run: () => Promise<T>): Promise<T>
}

export function buildSubmitInput(draft: Draft): SubmitCitizenReportInput {
  const urgencyReason = draft.triage?.urgencyReason?.trim()
  const triage = draft.triage
    ? {
        peopleInjured: draft.triage.peopleInjured,
        peopleTrapped: draft.triage.peopleTrapped,
        locationConfidence: draft.triage.locationConfidence,
        ...(urgencyReason ? { urgencyReason } : {}),
        ...pickRescueDetails(draft.triage),
      }
    : undefined
  const phone = draft.contact?.phone.trim()

  return {
    clientCreatedAt: draft.clientCreatedAt,
    idempotencyKey: draft.idempotencyKey,
    publicRef: draft.publicRef,
    secretHash: draft.secretHash,
    correlationId: draft.correlationId,
    payload: {
      reportType: draft.reportType,
      description: draft.description,
      severity: draft.severity,
      source: 'web',
      clientDraftRef: draft.clientDraftRef,
      ...(triage ? { triage } : {}),
      ...(draft.location ? { publicLocation: draft.location } : {}),
      ...(draft.municipalityId ? { municipalityId: draft.municipalityId } : {}),
      ...(draft.barangayId ? { barangayId: draft.barangayId } : {}),
      ...(draft.nearestLandmark ? { nearestLandmark: draft.nearestLandmark } : {}),
      ...(draft.uploadedMediaId ? { pendingMediaIds: [draft.uploadedMediaId] } : {}),
      ...(phone ? { contact: { phone, smsConsent: true as const } } : {}),
    },
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('timeout'))
    }, ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err: unknown) => {
        clearTimeout(timer)
        reject(err instanceof Error ? err : new Error(String(err)))
      },
    )
  })
}

function isPending(draft: Draft): boolean {
  return (
    (draft.syncState !== 'synced' || draft.photoPending === true) &&
    draft.retryCount < MAX_REJECTIONS
  )
}

export function createOutbox(deps: OutboxDeps) {
  const inFlight = new Map<string, Promise<SendOutcome>>()
  // Drafts are cleared after a successful send; remember the publicRef so a
  // late duplicate call (screen retry timer, second drain) reports success.
  const sentThisSession = new Map<string, string>()

  async function attempt(draftId: string): Promise<SendOutcome> {
    const loaded = await loadDraft(draftId)
    if ('kind' in loaded) return loaded
    const photoBlob = 'photoBlob' in loaded ? loaded.photoBlob : undefined
    let draft = loaded.draft
    if (!draft.photoPending) {
      const sent = await sendReport(draft, photoBlob)
      if ('kind' in sent) return sent
      draft = sent
    }
    return finishWithPhoto(draft, photoBlob)
  }

  async function loadDraft(draftId: string): Promise<LoadedDraft | SendOutcome> {
    try {
      return (await deps.store.load(draftId)) ?? { kind: 'missing' }
    } catch (err: unknown) {
      // Storage hiccup, not a verdict on the report: keep it queued.
      console.warn(`[outbox] could not read draft ${draftId}`, err)
      return { kind: 'transient' }
    }
  }

  /** Returns the sent draft, or the outcome to report when it is not done. */
  async function sendReport(
    draft: Draft,
    photoBlob: Blob | undefined,
  ): Promise<Draft | SendOutcome> {
    let toSend = draft
    try {
      await deps.ensureSignedIn()
      if (photoBlob && !toSend.uploadedMediaId) {
        toSend = { ...toSend, uploadedMediaId: deps.newUploadId() }
        await deps.store.save(toSend)
      }
      await withTimeout(
        deps.submitCitizenReport(buildSubmitInput(toSend)),
        deps.timeoutMs ?? SUBMIT_TIMEOUT_MS,
      )
    } catch (err: unknown) {
      return recordFailure(toSend, err)
    }
    if (!(await recordSent(toSend))) return { kind: 'sent', publicRef: toSend.publicRef }
    return toSend
  }

  async function finishWithPhoto(draft: Draft, photoBlob: Blob | undefined): Promise<SendOutcome> {
    const sent: SendOutcome = { kind: 'sent', publicRef: draft.publicRef }
    if (photoBlob && draft.uploadedMediaId) {
      const photoLeft = await sendPhoto(draft, photoBlob, draft.uploadedMediaId)
      if (photoLeft) return sent
    }
    sentThisSession.set(draft.id, draft.publicRef)
    await deps.store.clear(draft.id).catch(logStoreError)
    return sent
  }

  /**
   * The report is already in, so a photo failure never undoes that. Returns
   * true when the photo should be tried again on a later drain.
   */
  async function sendPhoto(draft: Draft, photo: Blob, uploadId: string): Promise<boolean> {
    try {
      await deps.uploadPhoto(photo, uploadId)
      return false
    } catch (err: unknown) {
      if (classifySubmitError(err) !== 'transient') {
        console.warn(`[outbox] photo for ${draft.publicRef} refused; report kept without it`, err)
        return false
      }
      await deps.store
        .save({ ...draft, syncState: 'synced', photoPending: true })
        .catch(logStoreError)
      return true
    }
  }

  // Transient failures keep the draft queued without spending a retry;
  // rejections count toward MAX_REJECTIONS; fatal ones stop retrying at once.
  async function recordFailure(draft: Draft, err: unknown): Promise<SendOutcome> {
    const errorClass = classifySubmitError(err)
    if (errorClass === 'transient') {
      await deps.store.save({ ...draft, syncState: 'syncing' }).catch(logStoreError)
      return { kind: 'transient' }
    }
    console.warn(`[outbox] send ${errorClass} for draft ${draft.id}`, err)
    const retryCount = errorClass === 'fatal' ? MAX_REJECTIONS : draft.retryCount + 1
    await deps.store.save({ ...draft, syncState: 'syncing', retryCount }).catch(logStoreError)
    return errorClass === 'fatal' ? { kind: 'fatal' } : { kind: 'rejected', retryCount }
  }

  /**
   * Saves the tracking entry and announces the send. Returns false when the
   * entry could not be saved: the draft is then kept as it is, so a later drain
   * resends it (the server replays the same result) and tries again.
   */
  async function recordSent(draft: Draft): Promise<boolean> {
    // Tracking needs the secret; without it the citizen cannot follow up.
    if (draft.secret && draft.location) {
      try {
        await deps.saveReport({
          publicRef: draft.publicRef,
          secret: draft.secret,
          reportType: draft.reportType,
          severity: draft.severity,
          lat: draft.location.lat,
          lng: draft.location.lng,
          submittedAt: Date.now(),
          ...(draft.municipalityLabel ? { municipalityLabel: draft.municipalityLabel } : {}),
        })
      } catch (err: unknown) {
        console.error('[outbox] failed to save report locally; keeping draft', err)
        sentThisSession.set(draft.id, draft.publicRef)
        deps.onSent?.(draft.publicRef)
        return false
      }
    }
    deps.onSent?.(draft.publicRef)
    return true
  }

  function sendDraft(draftId: string): Promise<SendOutcome> {
    const alreadySent = sentThisSession.get(draftId)
    if (alreadySent) return Promise.resolve({ kind: 'sent', publicRef: alreadySent })
    const running = inFlight.get(draftId)
    if (running) return running

    const run = () => attempt(draftId)
    const locked = deps.withLock ? deps.withLock(`bantayog-outbox:${draftId}`, run) : run()
    const promise = locked.finally(() => {
      inFlight.delete(draftId)
    })
    inFlight.set(draftId, promise)
    return promise
  }

  /** Sends every pending draft, oldest first. Returns the publicRefs sent. */
  async function drain(): Promise<string[]> {
    const pending = (await deps.store.list())
      .filter(isPending)
      .sort((a, b) => a.clientCreatedAt - b.clientCreatedAt)
    const sent: string[] = []
    for (const draft of pending) {
      const outcome = await sendDraft(draft.id)
      if (outcome.kind === 'sent') sent.push(outcome.publicRef)
      // No network: the rest would fail the same way. Try again next drain.
      if (outcome.kind === 'transient') break
    }
    return sent
  }

  return { sendDraft, drain }
}

function logStoreError(err: unknown): void {
  console.warn('[outbox] draft store write failed', err)
}
