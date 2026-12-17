import { describe, it, expect, vi } from 'vitest'
import type { Draft } from './draft-store'
import {
  classifySubmitError,
  createOutbox,
  MAX_REJECTIONS,
  TransientSendError,
  type OutboxDeps,
} from './outbox'

function makeDraft(overrides: Partial<Draft> = {}): Draft {
  const now = Date.now()
  return {
    id: 'draft-1',
    reportType: 'flood',
    barangay: 'San Jose',
    description: 'Water rising',
    severity: 'high',
    triage: { peopleInjured: false, peopleTrapped: false, locationConfidence: 'exact' },
    location: { lat: 14.1, lng: 122.9 },
    clientDraftRef: 'client-ref-1',
    publicRef: 'abc123de',
    secretHash: 'a'.repeat(64),
    secret: 'SECRETCODE234567',
    correlationId: '11111111-1111-4111-8111-111111111111',
    idempotencyKey: 'key-1',
    syncState: 'syncing',
    retryCount: 0,
    clientCreatedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function functionsError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code })
}

function makeHarness(drafts: Draft[], photos: Record<string, Blob> = {}) {
  const store = new Map(drafts.map((d) => [d.id, d]))
  const deps: OutboxDeps = {
    store: {
      load: (id) => {
        const draft = store.get(id)
        if (!draft) return Promise.resolve(null)
        const photoBlob = photos[id]
        return Promise.resolve(photoBlob ? { draft, photoBlob } : { draft })
      },
      save: (d) => {
        store.set(d.id, d)
        return Promise.resolve()
      },
      clear: (id) => {
        store.delete(id)
        return Promise.resolve()
      },
      list: () => Promise.resolve([...store.values()]),
    },
    ensureSignedIn: vi.fn(() => Promise.resolve('uid-1')),
    submitCitizenReport: vi.fn((input: { publicRef: string }) =>
      Promise.resolve({
        reportId: 'r1',
        publicRef: input.publicRef,
        materialized: true,
        replayed: false,
      }),
    ),
    newUploadId: vi.fn(() => 'upload-1'),
    uploadPhoto: vi.fn(() => Promise.resolve()),
    saveReport: vi.fn(() => Promise.resolve()),
    onSent: vi.fn(),
  }
  return { store, deps, outbox: createOutbox(deps) }
}

describe('classifySubmitError', () => {
  it('treats a callable transport failure (functions/internal, HTTP 0) as transient', () => {
    expect(classifySubmitError(functionsError('functions/internal', 'internal [0]'))).toBe(
      'transient',
    )
  })

  it('treats unavailable, deadline-exceeded and rate limits as transient', () => {
    for (const code of [
      'functions/unavailable',
      'functions/deadline-exceeded',
      'functions/resource-exhausted',
    ]) {
      expect(classifySubmitError(functionsError(code, 'x'))).toBe('transient')
    }
  })

  it('treats fetch failures, our own timeout, and auth network errors as transient', () => {
    expect(classifySubmitError(new TypeError('Failed to fetch'))).toBe('transient')
    expect(classifySubmitError(new Error('timeout'))).toBe('transient')
    expect(classifySubmitError(functionsError('auth/network-request-failed', 'x'))).toBe(
      'transient',
    )
  })

  it("treats Safari's fetch failure as transient but a refused upload as a rejection", () => {
    expect(classifySubmitError(new TypeError('Load failed'))).toBe('transient')
    expect(classifySubmitError(new Error('photo upload failed: 403'))).toBe('rejected')
  })

  it('treats a real server 500 as a rejection, not a network blip', () => {
    expect(classifySubmitError(functionsError('functions/internal', 'internal [500]'))).toBe(
      'rejected',
    )
  })

  it('treats auth and App Check failures as fatal', () => {
    expect(classifySubmitError(functionsError('auth/user-disabled', 'x'))).toBe('fatal')
    expect(classifySubmitError(functionsError('appCheck/fetch-status-error', 'x'))).toBe('fatal')
  })
})

describe('outbox.sendDraft', () => {
  it('sends the draft, saves it to My Reports with its secret, and clears it', async () => {
    const { store, deps, outbox } = makeHarness([makeDraft()])

    const outcome = await outbox.sendDraft('draft-1')

    expect(outcome).toEqual({ kind: 'sent', publicRef: 'abc123de' })
    expect(deps.saveReport).toHaveBeenCalledWith(
      expect.objectContaining({ publicRef: 'abc123de', secret: 'SECRETCODE234567' }),
    )
    expect(store.has('draft-1')).toBe(false)
    expect(deps.onSent).toHaveBeenCalledWith('abc123de')
  })

  it('keeps the draft queued without burning a retry on a transient failure', async () => {
    const { store, deps, outbox } = makeHarness([makeDraft()])
    vi.mocked(deps.submitCitizenReport).mockRejectedValueOnce(
      functionsError('functions/internal', 'internal [0]'),
    )

    const outcome = await outbox.sendDraft('draft-1')

    expect(outcome.kind).toBe('transient')
    expect(store.get('draft-1')?.retryCount).toBe(0)
    expect(store.get('draft-1')?.syncState).toBe('syncing')
  })

  it('reuses the persisted uploadId on retry so the idempotent payload is identical', async () => {
    const photo = new Blob(['x'], { type: 'image/jpeg' })
    const { deps, outbox } = makeHarness([makeDraft()], { 'draft-1': photo })
    vi.mocked(deps.submitCitizenReport).mockRejectedValueOnce(new Error('timeout'))

    await outbox.sendDraft('draft-1')
    await outbox.sendDraft('draft-1')

    expect(deps.newUploadId).toHaveBeenCalledTimes(1)
    const calls = vi.mocked(deps.submitCitizenReport).mock.calls
    expect(calls[0]?.[0].payload.pendingMediaIds).toEqual(['upload-1'])
    expect(calls[1]?.[0].payload.pendingMediaIds).toEqual(['upload-1'])
  })

  it('files the report before it uploads the photo', async () => {
    const photo = new Blob(['x'], { type: 'image/jpeg' })
    const { store, deps, outbox } = makeHarness([makeDraft()], { 'draft-1': photo })
    const order: string[] = []
    vi.mocked(deps.submitCitizenReport).mockImplementationOnce((input) => {
      order.push('report')
      return Promise.resolve({
        reportId: 'r1',
        publicRef: input.publicRef,
        materialized: true,
        replayed: false,
      })
    })
    vi.mocked(deps.uploadPhoto).mockImplementationOnce(() => {
      order.push('photo')
      return Promise.resolve()
    })

    const outcome = await outbox.sendDraft('draft-1')

    expect(outcome).toEqual({ kind: 'sent', publicRef: 'abc123de' })
    expect(order).toEqual(['report', 'photo'])
    expect(deps.uploadPhoto).toHaveBeenCalledWith(photo, 'upload-1')
    expect(store.has('draft-1')).toBe(false)
  })

  it('dedupes concurrent sends of the same draft into one request', async () => {
    const { deps, outbox } = makeHarness([makeDraft()])

    const [a, b] = await Promise.all([outbox.sendDraft('draft-1'), outbox.sendDraft('draft-1')])

    expect(a).toEqual(b)
    expect(deps.submitCitizenReport).toHaveBeenCalledTimes(1)
  })

  it('reports an already-sent draft as sent instead of missing', async () => {
    const { outbox } = makeHarness([makeDraft()])
    await outbox.sendDraft('draft-1')

    expect(await outbox.sendDraft('draft-1')).toEqual({ kind: 'sent', publicRef: 'abc123de' })
  })

  it('counts server rejections and stops at the limit', async () => {
    const { store, deps, outbox } = makeHarness([makeDraft()])
    vi.mocked(deps.submitCitizenReport).mockRejectedValue(
      functionsError('functions/invalid-argument', 'malformed payload'),
    )

    let outcome = await outbox.sendDraft('draft-1')
    for (let i = 1; i < MAX_REJECTIONS; i += 1) outcome = await outbox.sendDraft('draft-1')

    expect(outcome).toEqual({ kind: 'rejected', retryCount: MAX_REJECTIONS })
    expect(store.get('draft-1')?.retryCount).toBe(MAX_REJECTIONS)
  })

  it('sends the contact number when the reporter provided one', async () => {
    const { deps, outbox } = makeHarness([
      makeDraft({ contact: { phone: '+639171234567', smsConsent: true } }),
    ])

    await outbox.sendDraft('draft-1')

    expect(vi.mocked(deps.submitCitizenReport).mock.calls[0]?.[0].payload.contact).toEqual({
      phone: '+639171234567',
      smsConsent: true,
    })
  })
})

describe('outbox.sendDraft: failures that must not lose or strand a report', () => {
  it('counts the report as sent when only its photo fails, and sends the photo on the next drain', async () => {
    const photo = new Blob(['x'], { type: 'image/jpeg' })
    const { store, deps, outbox } = makeHarness([makeDraft()], { 'draft-1': photo })
    vi.mocked(deps.uploadPhoto).mockRejectedValueOnce(new TransientSendError('photo upload: 503'))

    const outcome = await outbox.sendDraft('draft-1')

    expect(outcome).toEqual({ kind: 'sent', publicRef: 'abc123de' })
    expect(deps.onSent).toHaveBeenCalledTimes(1)
    expect(deps.saveReport).toHaveBeenCalledTimes(1)
    // Not "waiting to send": the report is in; only the photo is left.
    expect(store.get('draft-1')).toMatchObject({ syncState: 'synced', photoPending: true })

    await outbox.drain()

    expect(deps.submitCitizenReport).toHaveBeenCalledTimes(1)
    expect(deps.uploadPhoto).toHaveBeenLastCalledWith(photo, 'upload-1')
    expect(deps.onSent).toHaveBeenCalledTimes(1)
    expect(store.has('draft-1')).toBe(false)
  })

  it('drops a photo the server refuses without losing the report', async () => {
    const photo = new Blob(['x'], { type: 'image/jpeg' })
    const { store, deps, outbox } = makeHarness([makeDraft()], { 'draft-1': photo })
    vi.mocked(deps.uploadPhoto).mockRejectedValueOnce(new Error('photo upload failed: 403'))

    const outcome = await outbox.sendDraft('draft-1')

    expect(outcome).toEqual({ kind: 'sent', publicRef: 'abc123de' })
    expect(store.has('draft-1')).toBe(false)
  })

  it('returns a retryable outcome when the draft store cannot be read', async () => {
    const { deps, outbox } = makeHarness([makeDraft()])
    deps.store.load = vi.fn(() => Promise.reject(new Error('IndexedDB unavailable')))

    await expect(outbox.sendDraft('draft-1')).resolves.toEqual({ kind: 'transient' })
  })

  it('keeps a delivered draft when its tracking entry cannot be saved, so a later drain retries', async () => {
    const { store, deps, outbox } = makeHarness([makeDraft()])
    vi.mocked(deps.saveReport).mockRejectedValueOnce(new Error('QuotaExceededError'))

    const outcome = await outbox.sendDraft('draft-1')

    expect(outcome).toEqual({ kind: 'sent', publicRef: 'abc123de' })
    expect(store.has('draft-1')).toBe(true)
  })

  it('sends each draft under a lock named for it, so two open tabs cannot send it twice', async () => {
    const { deps } = makeHarness([makeDraft()])
    const locked: string[] = []
    const outbox = createOutbox({
      ...deps,
      withLock: (name, run) => {
        locked.push(name)
        return run()
      },
    })

    await outbox.sendDraft('draft-1')

    expect(locked).toEqual(['bantayog-outbox:draft-1'])
  })
})

describe('outbox.drain', () => {
  it('sends every pending draft, oldest first, and skips exhausted ones', async () => {
    const { deps, outbox } = makeHarness([
      makeDraft({ id: 'new', publicRef: 'new00000', clientCreatedAt: 2 }),
      makeDraft({ id: 'old', publicRef: 'old00000', clientCreatedAt: 1, syncState: 'local_only' }),
      makeDraft({ id: 'dead', publicRef: 'dead0000', retryCount: MAX_REJECTIONS }),
    ])

    const sent = await outbox.drain()

    expect(sent).toEqual(['old00000', 'new00000'])
    expect(deps.submitCitizenReport).toHaveBeenCalledTimes(2)
  })

  it('stops at the first transient failure instead of hammering a dead network', async () => {
    const { deps, outbox } = makeHarness([
      makeDraft({ id: 'a', publicRef: 'aaaaaaaa', clientCreatedAt: 1 }),
      makeDraft({ id: 'b', publicRef: 'bbbbbbbb', clientCreatedAt: 2 }),
    ])
    vi.mocked(deps.submitCitizenReport).mockRejectedValueOnce(new TypeError('Failed to fetch'))

    expect(await outbox.drain()).toEqual([])
    expect(deps.submitCitizenReport).toHaveBeenCalledTimes(1)
  })
})
