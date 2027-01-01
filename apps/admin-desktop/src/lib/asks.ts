/** The last thing somebody was asked, and what they said. */
export interface Ask {
  id: string
  words: string
  at: number
  /** Which incident it is about. They were not sent there. */
  incidentId: string
  /** The alert did not reach their phone. */
  noRing?: true
  /** `gotAt` is later than `at` when it waited for signal. */
  answer?: { text: string; at: number; gotAt: number; hasPhoto: boolean }
}

/** A photo they took for the office. It stays away from the photos of callers. */
export interface TeamPhoto {
  id: string
  incidentId: string
  at: number
}

const record = (value: unknown) => (value ?? {}) as Record<string, unknown>
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const time = (value: unknown) => (typeof value === 'number' ? value : 0)

export function toAsk(value: unknown): Ask | undefined {
  const { id, words, at, reportId, noRing, answer } = record(value)
  if (!text(id) || !text(words)) return undefined
  const { text: said, at: saidAt, gotAt, hasPhoto } = record(answer)
  return {
    ...{ id: text(id), words: text(words), at: time(at), incidentId: text(reportId) },
    ...(noRing === true && { noRing }),
    ...(text(said) && {
      answer: {
        ...{ text: text(said), at: time(saidAt), gotAt: time(gotAt) || time(saidAt) },
        hasPhoto: hasPhoto === true,
      },
    }),
  }
}

export const toPhotos = (value: unknown): TeamPhoto[] =>
  (Array.isArray(value) ? value : [])
    .map(record)
    .map(({ id, reportId, at }) => ({ id: text(id), incidentId: text(reportId), at: time(at) }))
    .filter(({ id }) => id !== '')

/** One tap should not take longer. Then their phone is in a pocket, or they are in trouble. */
const PATIENCE_MS = 3 * 60_000

export const isUnanswered = ({ at, answer }: Ask, now: number) => !answer && now - at > PATIENCE_MS

/** The app stops showing a question to someone on no job after this time. */
const FRESH_MS = 2 * 60 * 60_000
export const isFresh = ({ at }: Ask, now: number) => now - at < FRESH_MS

/** The words are here, and the photo takes longer. */
export const isPhotoComing = ({ at, answer }: Ask, photos: TeamPhoto[]) =>
  answer?.hasPhoto === true && !photos.some((photo) => photo.at > at)

/** It may never come. Then somebody has to ask what it shows. */
export const isPhotoLate = (ask: Ask, photos: TeamPhoto[], now: number) =>
  isPhotoComing(ask, photos) && now - (ask.answer?.gotAt ?? now) > PATIENCE_MS

/** Everything one person was asked about one incident, the newest last. */
export const asksAbout = (
  { ask, askedBefore = [] }: { ask?: Ask; askedBefore?: Ask[] },
  incidentId: string,
) => [...askedBefore, ...(ask ? [ask] : [])].filter((one) => one.incidentId === incidentId)

interface Person {
  name: string
  ask?: Ask | undefined
  photos: TeamPhoto[]
  /** Not for somebody who is free. */
  camera?: { on: boolean; at: number } | undefined
  incidentId?: string
  dispatchId?: string
}
export interface Heard {
  key: string
  words: string
  /** Where it is on the page of the incident. */
  spot: string
  incidentId: string
}

/** What came in from the people outside: answers, and photos that nobody asked for. */
export function heardFrom({
  name,
  ask,
  photos,
  camera,
  incidentId = '',
  dispatchId = '',
}: Person): Heard[] {
  const answers = ask?.answer
    ? [
        {
          key: `${ask.id}:${ask.answer.text}`,
          words: `${name}: “${ask.words}” ${ask.answer.text}`,
          ...{ spot: ask.id, incidentId: ask.incidentId },
        },
      ]
    : []
  const shown = photos.map((photo) => ({
    ...{ key: photo.id, spot: photo.id, words: `${name} sent a photo.` },
    incidentId: photo.incidentId,
  }))
  const canLook = camera?.on
    ? [
        {
          key: `camera:${dispatchId}:${String(camera.at)}`,
          words: `${name} turned the camera on.`,
          ...{ spot: `camera-${dispatchId}`, incidentId },
        },
      ]
    : []
  return [...answers, ...shown, ...canLook]
}
