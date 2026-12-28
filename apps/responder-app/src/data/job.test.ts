import { describe, expect, it } from 'vitest'
import { stageNow, toJob } from './job'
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

  it('believes the office when it called the job off, whatever still waits', () => {
    const off = toJob('job', { ...doc, status: 'cancelled' })
    expect(stageNow(off, [saved({ kind: 'step', to: 'on_scene' })])).toBe('called_off')
  })
})
