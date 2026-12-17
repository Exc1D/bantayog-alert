import localforage from 'localforage'
import type { ReportType, Severity } from '@bantayog/shared-types'
import type { RescueDetails } from './rescue-details'

export type SyncState = 'local_only' | 'syncing' | 'synced'
export type LocationConfidence = 'exact' | 'approximate' | 'manual'

export interface DraftTriage extends RescueDetails {
  peopleInjured: boolean
  peopleTrapped: boolean
  locationConfidence: LocationConfidence
  urgencyReason?: string
}

export interface Draft {
  id: string
  reportType: ReportType
  barangay: string
  barangayId?: string
  description: string
  severity: Severity
  triage?: DraftTriage
  location?: { lat: number; lng: number }
  nearestLandmark?: string
  contact?: { phone: string; smsConsent: true }
  /** Stable ID generated once at creation, used for deduplication */
  clientDraftRef: string
  /** 8-char lowercase alphanumeric public tracking reference */
  publicRef: string
  /** SHA-256 hash of the one-time secret shown to the reporter */
  secretHash: string
  /**
   * The tracking secret itself. Device-local only (never sent; the server gets
   * secretHash). Kept so a report sent later by the background outbox can
   * still be saved to "My reports" with a working tracking code.
   */
  secret?: string
  /**
   * The photo's upload ID, chosen before the first send and named in the
   * report, so every retry sends the same payload and the server can pair the
   * photo with the report whichever arrives first.
   */
  uploadedMediaId?: string
  /** The report reached the server; only its photo is still to upload. */
  photoPending?: true
  municipalityLabel?: string
  /** UUID for end-to-end tracing */
  correlationId: string
  /** UUID for idempotency guard in backend processor */
  idempotencyKey: string
  municipalityId?: string
  syncState: SyncState
  retryCount: number
  smsFallbackSentAt?: number
  /** Stable timestamp for tiebreaking */
  clientCreatedAt: number
  createdAt: number
  updatedAt: number
}

export interface ExpiredDraftWithSmsFallback {
  draft: Draft
  smsFallbackSentAt: number
}

const TTL_NORMAL_MS = 24 * 3600 * 1000 // 24h
const TTL_SYNCING_MS = 72 * 3600 * 1000 // 72h for in-flight writes

interface DraftStorage {
  getItem(key: string): Promise<Draft | null>
  setItem(key: string, value: Draft): Promise<Draft>
  removeItem(key: string): Promise<void>
  keys(): Promise<string[]>
}

interface PhotoStorage {
  getItem(key: string): Promise<Blob | null>
  setItem(key: string, value: Blob): Promise<Blob>
  removeItem(key: string): Promise<void>
}

// Exported for test instrumentation — callers must call resetCache() before each test
let _draftStorage: DraftStorage | undefined
let _photoStorage: PhotoStorage | undefined

export function _resetStorageCache(): void {
  _draftStorage = undefined
  _photoStorage = undefined
}

function getDraftStorage(): DraftStorage {
  _draftStorage ??= localforage.createInstance({
    name: 'bantayog-drafts',
    storeName: 'drafts',
  }) as unknown as DraftStorage
  return _draftStorage
}

function getPhotoStorage(): PhotoStorage {
  _photoStorage ??= localforage.createInstance({
    name: 'bantayog-photos',
    storeName: 'photos',
  }) as unknown as PhotoStorage
  return _photoStorage
}

async function isBlobReadable(blob: Blob): Promise<boolean> {
  try {
    await blob.slice(0, 1).arrayBuffer()
    return true
  } catch {
    return false
  }
}

export const draftStore = {
  async save(draft: Draft): Promise<void> {
    const toSave: Draft = { ...draft, updatedAt: Date.now() }
    await getDraftStorage().setItem(draft.id, toSave)
  },

  async saveWithPhoto(draft: Draft, photoBlob: Blob): Promise<void> {
    const toSave: Draft = { ...draft, updatedAt: Date.now() }
    // Photo first: the outbox may drain the moment the draft exists, and must
    // not send it without its evidence.
    await getPhotoStorage().setItem(draft.id, photoBlob)
    await getDraftStorage().setItem(draft.id, toSave)
  },

  async load(
    id: string,
  ): Promise<{ draft: Draft; photoBlob?: Blob } | ExpiredDraftWithSmsFallback | null> {
    const draft = await getDraftStorage().getItem(id)
    if (!draft) return null

    const ttl = draft.syncState === 'syncing' ? TTL_SYNCING_MS : TTL_NORMAL_MS
    const isExpired = Date.now() - draft.updatedAt > ttl

    if (isExpired) {
      if (draft.smsFallbackSentAt) {
        const result: ExpiredDraftWithSmsFallback = {
          draft,
          smsFallbackSentAt: draft.smsFallbackSentAt,
        }
        await this.clear(id)
        return result
      }
      await this.clear(id)
      return null
    }

    const photoBlob = await getPhotoStorage()
      .getItem(id)
      .catch(() => null)
    if (photoBlob) {
      const readable = await isBlobReadable(photoBlob)
      if (!readable) {
        await getPhotoStorage()
          .removeItem(id)
          .catch(() => undefined)
        return { draft }
      }
      return { draft, photoBlob }
    }

    return { draft }
  },

  async clear(id: string): Promise<void> {
    await getDraftStorage().removeItem(id)
    await getPhotoStorage()
      .removeItem(id)
      .catch(() => undefined)
  },

  async list(): Promise<Draft[]> {
    const fresh: Draft[] = []
    const keys = await getDraftStorage().keys()
    for (const key of keys) {
      const draft = await getDraftStorage().getItem(key)
      if (!draft) continue
      const ttl = draft.syncState === 'syncing' ? TTL_SYNCING_MS : TTL_NORMAL_MS
      if (Date.now() - draft.updatedAt <= ttl) {
        fresh.push(draft)
      } else {
        await this.clear(draft.id).catch(() => undefined)
      }
    }
    return fresh
  },

  async recoverOrphaned(): Promise<Draft[]> {
    const all = await this.list()
    return all.filter((d) => d.syncState === 'syncing')
  },
}
