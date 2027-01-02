import { describe, expect, it } from 'vitest'
import type { MyReport } from '../components/MapTab/types.js'
import { buildTrackingTimeline, type TrackingNarrativeEvent } from './tracking-timeline.js'
import { translate } from './translations.js'

const baseReport = {
  publicRef: 'BNTY-1234',
  reportType: 'flood',
  severity: 'high',
  lat: 14.11,
  lng: 122.95,
  submittedAt: 1_713_350_000_000,
  municipalityLabel: 'Daet',
} satisfies Omit<MyReport, 'status'>

// Titles are message keys; compare them as the English screen shows them.
function englishTitles(events: TrackingNarrativeEvent[]) {
  return events.map((event) => [translate('en', event.title), event.at])
}

describe('buildTrackingTimeline', () => {
  it.each([
    ['draft_inbox', 'received', []],
    ['new', 'received', []],
    ['awaiting_verify', 'being_reviewed', ['received']],
    ['verified', 'being_reviewed', ['received']],
    ['reopened', 'being_reviewed', ['received']],
    ['assigned', 'response_coordinated', ['received', 'being_reviewed']],
    ['acknowledged', 'response_coordinated', ['received', 'being_reviewed']],
    ['en_route', 'response_coordinated', ['received', 'being_reviewed']],
    ['on_scene', 'response_coordinated', ['received', 'being_reviewed']],
    ['resolved', 'addressed', ['received', 'being_reviewed', 'response_coordinated']],
    ['closed', 'addressed', ['received', 'being_reviewed', 'response_coordinated']],
    ['cancelled', 'addressed', ['received']],
    ['cancelled_false_report', 'not_accepted', ['received', 'being_reviewed']],
    ['merged_as_duplicate', 'addressed', ['received', 'being_reviewed']],
  ] as const)(
    'maps %s to %s without marking a later stage reached',
    (status, currentStage, reachedStages) => {
      const timeline = buildTrackingTimeline({ ...baseReport, status })

      expect(timeline.currentStage).toBe(currentStage)
      expect(
        timeline.stages.filter((stage) => stage.state === 'reached').map((stage) => stage.id),
      ).toEqual(reachedStages)

      const currentIndex = timeline.stages.findIndex((stage) => stage.state === 'current')
      expect(currentIndex).toBeGreaterThanOrEqual(0)
      expect(
        timeline.stages.slice(currentIndex + 1).every((stage) => stage.state === 'upcoming'),
      ).toBe(true)
    },
  )

  it('renders rejection as a terminal not-accepted path without responder progress', () => {
    const timeline = buildTrackingTimeline({ ...baseReport, status: 'rejected' })

    expect(timeline.currentStage).toBe('not_accepted')
    expect(timeline.stages.map((stage) => stage.id)).toEqual([
      'received',
      'being_reviewed',
      'not_accepted',
    ])
    expect(timeline.stages.find((stage) => stage.id === 'not_accepted')?.state).toBe('current')
    expect(timeline.stages.some((stage) => stage.id === 'response_coordinated')).toBe(false)
  })

  it('falls back conservatively for an unknown status without throwing', () => {
    const timeline = buildTrackingTimeline({
      ...baseReport,
      status: 'garbage-status' as MyReport['status'],
    })

    expect(timeline.currentStage).toBe('received')
    expect(timeline.fineStatus).toBe('track.fine.unavailable')
    expect(timeline.stages.find((stage) => stage.id === 'being_reviewed')?.state).toBe('upcoming')
  })

  it('does not invent dated transition events when no transition timestamp exists', () => {
    const withoutTransition = buildTrackingTimeline({ ...baseReport, status: 'en_route' })
    const withTransition = buildTrackingTimeline({
      ...baseReport,
      status: 'en_route',
      lastStatusAt: baseReport.submittedAt + 60_000,
    })

    expect(withoutTransition.events).toHaveLength(1)
    expect(withTransition.events).toHaveLength(2)
    expect(englishTitles(withTransition.events)[1]).toEqual([
      'Responder on the way',
      baseReport.submittedAt + 60_000,
    ])
  })

  it('dates each step from the status history: when it was seen, assigned, and help left', () => {
    const t0 = baseReport.submittedAt
    const timeline = buildTrackingTimeline({ ...baseReport, status: 'en_route' }, [
      { status: 'new', at: t0 + 1_000 },
      { status: 'awaiting_verify', at: t0 + 120_000 },
      { status: 'verified', at: t0 + 300_000 },
      { status: 'assigned', at: t0 + 360_000 },
      { status: 'acknowledged', at: t0 + 400_000 },
      { status: 'en_route', at: t0 + 600_000 },
    ])

    expect(englishTitles(timeline.events)).toEqual([
      ['Report received', t0],
      ['Seen by MDRRMO', t0 + 120_000],
      ['Verified by MDRRMO', t0 + 300_000],
      ['Responder assigned', t0 + 360_000],
      ['Responder confirmed', t0 + 400_000],
      ['Responder on the way', t0 + 600_000],
    ])
  })

  it('ends with what is true now, also when a status comes back', () => {
    const t0 = baseReport.submittedAt
    const timeline = buildTrackingTimeline({ ...baseReport, status: 'verified' }, [
      { status: 'verified', at: t0 + 100 },
      { status: 'verified', at: t0 + 150 },
      { status: 'reopened', at: t0 + 200 },
      { status: 'verified', at: t0 + 300 },
    ])

    expect(englishTitles(timeline.events)).toEqual([
      ['Report received', t0],
      ['Verified by MDRRMO', t0 + 100],
      ['Your report is under review again', t0 + 200],
      ['Verified by MDRRMO', t0 + 300],
    ])
  })

  it('dates a second closing from the report when the history only has the first', () => {
    const t0 = baseReport.submittedAt
    const timeline = buildTrackingTimeline(
      { ...baseReport, status: 'closed', lastStatusAt: t0 + 900 },
      [
        { status: 'closed', at: t0 + 100 },
        { status: 'reopened', at: t0 + 200 },
      ],
    )
    expect(timeline.events.at(-1)).toMatchObject({ at: t0 + 900, title: 'track.head.resolved' })
  })

  it('dates the current status from the report when the history has not caught up', () => {
    const t0 = baseReport.submittedAt
    const timeline = buildTrackingTimeline(
      { ...baseReport, status: 'en_route', lastStatusAt: t0 + 900 },
      [
        { status: 'awaiting_verify', at: t0 + 100 },
        { status: 'assigned', at: t0 + 400 },
      ],
    )

    expect(englishTitles(timeline.events).at(-1)).toEqual(['Responder on the way', t0 + 900])
  })

  it('never shows a step the live status has not reached yet', () => {
    const t0 = baseReport.submittedAt
    const timeline = buildTrackingTimeline(
      { ...baseReport, status: 'verified', lastStatusAt: t0 + 300 },
      [
        { status: 'verified', at: t0 + 300 },
        { status: 'assigned', at: t0 + 500 },
      ],
    )

    expect(englishTitles(timeline.events).map(([title]) => title)).not.toContain(
      'Responder assigned',
    )
  })
})
