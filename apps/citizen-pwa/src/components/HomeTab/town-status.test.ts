import { describe, expect, it } from 'vitest'
import type { AlertDoc } from '@bantayog/shared-types'
import type { PublicIncident } from '../MapTab/types.js'
import {
  interruptingAlert,
  earlierAlert,
  getTownStatus,
  type TownStatusInput,
} from './town-status.js'

const NOW = 1_800_000_000_000
const HOUR = 3_600_000

const alert = (over: Partial<AlertDoc> = {}): AlertDoc => ({
  id: 'a1',
  title: 'Flood Alert',
  body: 'Move to higher ground',
  severity: 'high',
  publishedAt: NOW - HOUR,
  publishedBy: 'ops',
  ...over,
})

const incident = (over: Partial<PublicIncident> = {}): PublicIncident => ({
  id: 'i1',
  reportType: 'flood',
  severity: 'high',
  status: 'verified',
  barangayId: 'Lag-on',
  municipalityLabel: 'Daet',
  publicLocation: { lat: 14.1, lng: 122.9 },
  submittedAt: NOW - HOUR,
  ...over,
})

const status = (over: Partial<TownStatusInput> = {}) =>
  getTownStatus({
    alerts: [],
    alertsError: null,
    alertsLoading: false,
    incidents: [],
    incidentsComplete: true,
    incidentsError: null,
    incidentsLoading: false,
    now: NOW,
    townId: 'daet',
    ...over,
  })

describe('getTownStatus', () => {
  it('says quiet only when alerts and incidents both answered in full with nothing active', () => {
    expect(status().kind).toBe('quiet')
    expect(status({ alertsLoading: true }).kind).toBe('checking')
    expect(status({ incidentsLoading: true }).kind).toBe('checking')
    expect(status({ alertsError: new Error('offline') }).kind).toBe('unknown')
    expect(status({ incidentsError: new Error('offline') }).kind).toBe('unknown')
    expect(status({ incidentsComplete: false }).kind).toBe('unknown')
  })

  it('does not count finished incidents as happening now', () => {
    expect(
      status({ incidents: [incident({ status: 'resolved' }), incident({ status: 'closed' })] })
        .kind,
    ).toBe('quiet')
    expect(status({ incidents: [incident({ status: 'reopened' })] }).kind).toBe('active')
  })

  it('shows known danger even while another source is loading or failing', () => {
    expect(status({ incidents: [incident()], alertsError: new Error('x') }).kind).toBe('active')
    expect(status({ incidents: [incident()], alertsLoading: true }).kind).toBe('active')
    expect(status({ alerts: [alert()], incidentsError: new Error('x') }).kind).toBe('alert')
  })

  it('marks active reports that could not be refreshed', () => {
    expect(status({ incidents: [incident()] })).toMatchObject({ isStale: false })
    expect(status({ incidents: [incident()], incidentsError: new Error('x') })).toMatchObject({
      isStale: true,
    })
  })

  it('puts the newest active report first', () => {
    const result = status({
      incidents: [incident({ id: 'old', submittedAt: 1 }), incident({ id: 'new' })],
    })
    expect(result.kind === 'active' && result.incidents.map((i) => i.id)).toEqual(['new', 'old'])
  })

  it('leads with the most severe official alert that is still current', () => {
    const result = status({
      alerts: [alert({ id: 'low', severity: 'low' }), alert({ id: 'crit', severity: 'critical' })],
      incidents: [incident()],
    })
    expect(result).toMatchObject({ kind: 'alert', isEmergency: true, alert: { id: 'crit' } })
    expect(status({ alerts: [alert({ severity: 'low' })] })).toMatchObject({ isEmergency: false })
  })

  it('stops leading with an alert after its end time, or a day after it was issued', () => {
    const dayOld = alert({ publishedAt: NOW - 25 * HOUR })
    expect(status({ alerts: [dayOld] }).kind).toBe('quiet')
    expect(status({ alerts: [{ ...dayOld, endsAt: NOW + HOUR }] }).kind).toBe('alert')
    expect(status({ alerts: [alert({ endsAt: NOW - 1 })] }).kind).toBe('quiet')
  })

  it("does not raise another town's alert, unless no town is chosen yet", () => {
    const basud = alert({ municipalityIds: ['basud'] })
    expect(status({ alerts: [basud] }).kind).toBe('quiet')
    expect(status({ alerts: [basud], townId: undefined }).kind).toBe('alert')
    expect(status({ alerts: [alert({ municipalityIds: ['basud', 'daet'] })] }).kind).toBe('alert')
  })

  it('asks for a town before saying anything about one', () => {
    expect(status({ townId: undefined }).kind).toBe('choose')
  })
})

describe('earlierAlert', () => {
  it('keeps a recent alert findable once it no longer leads', () => {
    const old = alert({ publishedAt: NOW - 25 * HOUR })
    expect(earlierAlert([old], 'daet', NOW)).toBe(old)
    expect(earlierAlert([alert()], 'daet', NOW)).toBeNull()
    expect(earlierAlert([alert({ publishedAt: NOW - 8 * 24 * HOUR })], 'daet', NOW)).toBeNull()
  })
})

describe('interruptingAlert', () => {
  const daet = { municipalityIds: ['daet'] }
  const order = alert({ id: 'go', kind: 'evacuation_order', severity: 'critical', ...daet })
  const ask = (alerts: AlertDoc[], read: string[] = []) =>
    interruptingAlert({ alerts, now: NOW, townId: 'daet' }, ({ id }) => !read.includes(id))?.id

  it('shows an order to leave before anything newer, then the next emergency', () => {
    const newer = { publishedAt: order.publishedAt + 60_000, ...daet }
    const flood = alert({ id: 'flood', kind: 'flood', severity: 'high', ...newer })
    const noClasses = alert({ id: 'classes', severity: 'info', ...newer })
    const all = [noClasses, flood, order]
    expect(ask(all)).toBe('go')
    expect(ask(all, ['go'])).toBe('flood')
    expect(ask(all, ['go', 'flood'])).toBeUndefined()
  })

  it('leaves another town, and what is over, to the bell', () => {
    expect(ask([{ ...order, municipalityIds: ['basud'] }])).toBeUndefined()
    expect(ask([{ ...order, overNote: '' }])).toBeUndefined()
  })
})
