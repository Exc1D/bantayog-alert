import { describe, expect, it } from 'vitest'
import { asTold, byConcern, inHand, stageNow, toJob, withSaved } from './job'
import type { Saved, Update } from './outbox'

const doc = {
  reportId: 'rep',
  status: 'pending',
  municipalityId: 'daet',
  assignedTo: { uid: 'u', agencyId: 'bfp', municipalityId: 'daet' },
  incident: {
    reportType: 'fire',
    severity: 'high',
    municipalityLabel: 'Daet',
    barangayId: 'Bagasbas',
    location: { lat: 14.1, lng: 122.9 },
    pin: 'exact',
  },
  dispatchedAt: 1,
  acknowledgementDeadlineAt: 2,
}
const saved = (update: Update, dispatchId = 'job'): Saved => ({
  ...{ id: crypto.randomUUID(), uid: 'u', dispatchId, update, at: 1, heldUntil: 0 },
})

describe('toJob', () => {
  it('reads what and where from the copy on the dispatch, not from the report', () => {
    expect(toJob('job', doc)).toMatchObject({
      ...{ stage: 'asked', type: 'fire', barangay: 'Bagasbas', town: 'Daet', townId: 'daet' },
      ...{ pin: 'exact', location: { lat: 14.1, lng: 122.9 } },
    })
  })

  it('still shows a job when parts of it are broken or new', () => {
    const job = toJob('job', { status: 'en_route', lifeSafety: 7, tell: 'x', somethingNew: 1 })
    expect(job).toMatchObject({ stage: 'on_the_way', type: 'other', pin: 'exact' })
    expect(job.people).toBeUndefined()
    expect(job.news).toBeUndefined()
  })

  it('never shows "unknown" as if it were a place', () => {
    const incident = { ...doc.incident, barangayId: 'unknown' }
    expect(toJob('job', { ...doc, incident }).barangay).toBe('')
  })

  it('doubts the pin of an old dispatch when the caller was somewhere else', () => {
    const { pin: _, ...incident } = doc.incident
    const lifeSafety = { trapped: true, injured: false, reporterOnScene: false }
    expect(toJob('job', { ...doc, incident, lifeSafety }).pin).toBe('caller')
  })
})

describe('stageNow', () => {
  const job = toJob('job', doc)

  it('follows what was tapped, before the office has it', () => {
    expect(stageNow(job, [])).toBe('asked')
    expect(stageNow(job, [saved({ kind: 'accept' })])).toBe('said_yes')
    const waiting = [
      saved({ kind: 'accept' }),
      saved({ kind: 'step', to: 'acknowledged' }),
      saved({ kind: 'step', to: 'en_route' }),
    ]
    expect(stageNow(job, waiting)).toBe('on_the_way')
  })

  it('does not mix up two jobs, and saying something changes nothing', () => {
    expect(stageNow(job, [saved({ kind: 'accept' }, 'other')])).toBe('asked')
    expect(stageNow(job, [saved({ kind: 'say', text: 'x' }), saved({ kind: 'sos' })])).toBe('asked')
  })

  it('does not go back when an old tap is still on its way', () => {
    const there = toJob('job', { ...doc, status: 'on_scene' })
    const waiting = [saved({ kind: 'accept' }), saved({ kind: 'step', to: 'en_route' })]
    expect(stageNow(there, waiting)).toBe('at_scene')
  })

  it('believes the office when it called the job off, whatever still waits', () => {
    const off = toJob('job', { ...doc, status: 'cancelled' })
    expect(stageNow(off, [saved({ kind: 'step', to: 'on_scene' })])).toBe('called_off')
  })
})

describe('the camera', () => {
  const on = toJob('job', { ...doc, camera: { on: true, at: 100 } })
  const camera = (on: boolean, more: Partial<Saved> = {}) => ({
    ...saved({ kind: 'camera', on }),
    ...more,
  })

  it('is on by their own word, and stays so while the copy on the phone is older', () => {
    expect(withSaved(toJob('job', doc), []).isCameraOn).toBe(false)
    expect(withSaved(on, []).isCameraOn).toBe(true)
    expect(withSaved(on, [camera(false)]).isCameraOn).toBe(false)
    expect(withSaved(on, [camera(false, { arrivedAt: 200 })]).isCameraOn).toBe(false)
    // The live copy is newer: nothing left to wait for.
    expect(asTold(on, camera(true, { arrivedAt: 100 }))).toBe(on)
  })

  it('gives only the pages that still wait for an answer', () => {
    const watch = { a: { offer: 'x', iceServers: [] }, b: { answer: 'y' }, c: null }
    expect(toJob('job', { ...doc, watch }).watches).toEqual([
      { id: 'a', offer: 'x', iceServers: [] },
    ])
  })
})

describe('what the server has, before this phone hears about it', () => {
  const job = toJob('job', doc)
  const arrived = (update: Update, more: Partial<Saved> = {}) => ({
    ...saved(update),
    arrivedAt: 50,
    ...more,
  })

  it('shows as known, and never goes back to the step before', () => {
    const mine = [arrived({ kind: 'accept' }), arrived({ kind: 'step', to: 'en_route' })]
    expect(withSaved(job, mine)).toMatchObject({
      ...{ stage: 'on_the_way', now: 'on_the_way', status: 'en_route', waiting: [], refused: [] },
    })
    expect(withSaved(job, [arrived({ kind: 'finish', summary: 'Done' })]).stage).toBe('finished')
    const said = [arrived({ kind: 'backup', reason: 'Boat' }), arrived({ kind: 'say', text: 'x' })]
    expect(withSaved(job, said)).toMatchObject({
      ...{ backupAt: 50, backupWhat: 'Boat', says: { text: 'x', at: 50 } },
    })
  })

  it('is over as soon as the job shows it, or something later', () => {
    const live = (more: object) => toJob('job', { ...doc, ...more })
    const isShown = (one: ReturnType<typeof live>, update: Update) =>
      asTold(one, arrived(update)) === one
    expect(isShown(live({ status: 'accepted' }), { kind: 'accept' })).toBe(true)
    expect(isShown(live({ status: 'on_scene' }), { kind: 'step', to: 'en_route' })).toBe(true)
    expect(isShown(live({ status: 'cancelled' }), { kind: 'finish', summary: 'x' })).toBe(true)
    expect(isShown(live({ status: 'en_route' }), { kind: 'step', to: 'on_scene' })).toBe(false)
    const newer = live({ backupRequestedAt: 50, says: { text: 'y', at: 51 }, sosAnsweredAt: 60 })
    expect(isShown(newer, { kind: 'backup', reason: 'Boat' })).toBe(true)
    expect(isShown(newer, { kind: 'say', text: 'x' })).toBe(true)
    expect(isShown(newer, { kind: 'sos' })).toBe(true)
  })

  it('never hides a new call for the same job', () => {
    const no = arrived({ kind: 'decline', reason: 'Far' }, { callAt: job.sentAt })
    expect(withSaved(job, [no]).stage).toBe('said_no')
    expect(withSaved({ ...job, sentAt: 99 }, [no]).stage).toBe('asked')
  })
})

it('names first the job they are driving to, then the newest that is off', () => {
  const off = (id: string, changedAt: number) => ({ ...toJob(id, {}), changedAt })
  const all = [off('old', 1), off('in hand', 5), off('never answered', 9)]
  const order = (lastId?: string) => [...all].sort(byConcern(lastId)).map(({ id }) => id)
  expect(order('in hand')).toEqual(['in hand', 'never answered', 'old'])
  expect(order()).toEqual(['never answered', 'in hand', 'old'])
})

it('takes the job they are furthest with for the one in hand, not the one sent last', () => {
  const open = (id: string, status: string) => withSaved(toJob(id, { status }), [])
  const newest = open('newest', 'accepted')
  expect(inHand([newest, open('older', 'en_route')])?.id).toBe('older')
  expect(inHand([open('call', 'pending'), newest])?.id).toBe('newest')
  expect(inHand([open('call', 'pending')])).toBeUndefined()
})
