import { describe, expect, it } from 'vitest'
import {
  dispatchDocSchema,
  dispatchStatusSchema,
  lifeSafetyFromOps,
  lifeSafetyFromTriage,
} from './dispatches.js'
import { isValidDispatchTransition } from './index.js'

const ts = 1713350400000

describe('dispatchDocSchema', () => {
  it('accepts the responder brief copied from the report at dispatch time', () => {
    expect(
      dispatchDocSchema.parse({
        reportId: 'r-1',
        assignedTo: { uid: 'resp-1', agencyId: 'bfp', municipalityId: 'daet' },
        dispatchedBy: 'admin-1',
        dispatchedByRole: 'municipal_admin',
        dispatchedAt: ts,
        status: 'pending',
        statusUpdatedAt: ts,
        acknowledgementDeadlineAt: ts + 180000,
        idempotencyKey: 'k1',
        idempotencyPayloadHash: 'a'.repeat(64),
        schemaVersion: 1,
        lifeSafety: { trapped: true, injured: false, urgencyReason: 'On the roof' },
      }),
    ).toMatchObject({
      lifeSafety: { trapped: true, injured: false, urgencyReason: 'On the roof' },
    })
  })

  it('keeps parsing a brief that carries fields this build does not know yet', () => {
    // Responder builds in the field parse dispatches with this schema; a
    // newer server adding a life-safety field must not make them fail.
    const parsed = dispatchDocSchema.parse({
      reportId: 'r-1',
      assignedTo: { uid: 'resp-1', agencyId: 'bfp', municipalityId: 'daet' },
      dispatchedBy: 'admin-1',
      dispatchedByRole: 'municipal_admin',
      dispatchedAt: ts,
      status: 'pending',
      statusUpdatedAt: ts,
      acknowledgementDeadlineAt: ts + 180000,
      idempotencyKey: 'k1',
      idempotencyPayloadHash: 'a'.repeat(64),
      schemaVersion: 1,
      lifeSafety: { trapped: true, injured: false, someFutureField: 'x' },
    })
    expect(parsed.lifeSafety).toEqual({ trapped: true, injured: false })
  })

  it('carries the rescue details and drops values this build does not know', () => {
    const parsed = dispatchDocSchema.parse({
      reportId: 'r-1',
      assignedTo: { uid: 'resp-1', agencyId: 'bfp', municipalityId: 'daet' },
      dispatchedBy: 'admin-1',
      dispatchedByRole: 'municipal_admin',
      dispatchedAt: ts,
      status: 'pending',
      statusUpdatedAt: ts,
      acknowledgementDeadlineAt: ts + 180000,
      idempotencyKey: 'k1',
      idempotencyPayloadHash: 'a'.repeat(64),
      schemaVersion: 1,
      lifeSafety: {
        trapped: true,
        injured: false,
        peopleNeedingHelp: 4,
        vulnerableGroups: ['older_adult', 'a_group_added_later'],
        peoplePosition: 'a_position_added_later',
        reporterOnScene: false,
      },
    })
    expect(parsed.lifeSafety).toEqual({
      trapped: true,
      injured: false,
      peopleNeedingHelp: 4,
      vulnerableGroups: ['older_adult'],
      reporterOnScene: false,
    })
  })

  it('accepts a canonical pending dispatch', () => {
    expect(
      dispatchDocSchema.parse({
        reportId: 'r-1',
        assignedTo: {
          uid: 'resp-1',
          agencyId: 'bfp',
          municipalityId: 'daet',
        },
        dispatchedBy: 'admin-1',
        dispatchedByRole: 'municipal_admin',
        dispatchedAt: ts,
        status: 'pending',
        statusUpdatedAt: ts,
        acknowledgementDeadlineAt: ts + 180000,
        idempotencyKey: 'k1',
        idempotencyPayloadHash: 'a'.repeat(64),
        schemaVersion: 1,
      }),
    ).toMatchObject({ status: 'pending' })
  })

  it('accepts needs_admin status', () => {
    expect(
      dispatchDocSchema.parse({
        reportId: 'r-1',
        assignedTo: {
          uid: 'resp-1',
          agencyId: 'bfp',
          municipalityId: 'daet',
        },
        dispatchedBy: 'admin-1',
        dispatchedByRole: 'municipal_admin',
        dispatchedAt: ts,
        status: 'needs_admin',
        statusUpdatedAt: ts,
        acknowledgementDeadlineAt: ts + 180000,
        idempotencyKey: 'k1',
        idempotencyPayloadHash: 'a'.repeat(64),
        schemaVersion: 1,
      }),
    ).toMatchObject({ status: 'needs_admin' })
  })

  it('accepts escalated status', () => {
    expect(
      dispatchDocSchema.parse({
        reportId: 'r-1',
        assignedTo: {
          uid: 'resp-1',
          agencyId: 'bfp',
          municipalityId: 'daet',
        },
        dispatchedBy: 'admin-1',
        dispatchedByRole: 'municipal_admin',
        dispatchedAt: ts,
        status: 'escalated',
        statusUpdatedAt: ts,
        acknowledgementDeadlineAt: ts + 180000,
        idempotencyKey: 'k1',
        idempotencyPayloadHash: 'a'.repeat(64),
        schemaVersion: 1,
      }),
    ).toMatchObject({ status: 'escalated' })
  })

  it('rejects invalid status', () => {
    expect(() =>
      dispatchDocSchema.parse({
        reportId: 'r-1',
        assignedTo: {
          uid: 'resp-1',
          agencyId: 'bfp',
          municipalityId: 'daet',
        },
        dispatchedBy: 'admin-1',
        dispatchedByRole: 'municipal_admin',
        dispatchedAt: ts,
        status: 'unknown',
        statusUpdatedAt: ts,
        acknowledgementDeadlineAt: ts + 180000,
        idempotencyKey: 'k1',
        idempotencyPayloadHash: 'a'.repeat(64),
        schemaVersion: 1,
      }),
    ).toThrow()
  })
})

describe('lifeSafetyFromTriage', () => {
  // One rule for the admin queue and the responder brief, so they never
  // disagree about whether a report has people at risk.
  it('turns the stored triage answers into the life-safety brief', () => {
    expect(
      lifeSafetyFromTriage({
        peopleTrapped: true,
        peopleInjured: false,
        locationConfidence: 'manual',
        urgencyReason: ' Lola cannot swim ',
        peopleNeedingHelp: 3,
        vulnerableGroups: ['older_adult', 'older_adult'],
        peoplePosition: 'roof',
        reporterOnScene: false,
      }),
    ).toEqual({
      trapped: true,
      injured: false,
      urgencyReason: 'Lola cannot swim',
      peopleNeedingHelp: 3,
      vulnerableGroups: ['older_adult'],
      peoplePosition: 'roof',
      reporterOnScene: false,
    })
  })

  it('has nothing to say when nobody is at risk, whatever else was answered', () => {
    expect(
      lifeSafetyFromTriage({
        peopleTrapped: false,
        peopleInjured: false,
        locationConfidence: 'exact',
        peoplePosition: 'ground_floor',
        reporterOnScene: true,
      }),
    ).toBeUndefined()
  })

  it('ignores malformed data instead of throwing', () => {
    expect(lifeSafetyFromTriage(undefined)).toBeUndefined()
    expect(lifeSafetyFromTriage('trapped')).toBeUndefined()
    expect(lifeSafetyFromTriage({ peopleTrapped: 'yes' })).toBeUndefined()
  })
})

describe('dispatchStatusSchema', () => {
  it('accepts all valid dispatch status values including unable_to_complete, needs_admin, escalated', () => {
    const statuses = [
      'pending',
      'accepted',
      'acknowledged',
      'en_route',
      'on_scene',
      'resolved',
      'declined',
      'timed_out',
      'cancelled',
      'superseded',
      'unable_to_complete',
      'needs_admin',
      'escalated',
    ] as const
    for (const status of statuses) {
      expect(dispatchStatusSchema.parse(status)).toBe(status)
    }
  })

  it('rejects invalid status value', () => {
    expect(() => dispatchStatusSchema.parse('invalid')).toThrow()
  })
})

describe('DISPATCH_TRANSITIONS — dispatch hardening additions', () => {
  it('allows pending → needs_admin (deadline exceeded, no candidates)', () => {
    expect(isValidDispatchTransition('pending', 'needs_admin')).toBe(true)
  })

  it('allows pending → escalated (auto-escalated to new responder)', () => {
    expect(isValidDispatchTransition('pending', 'escalated')).toBe(true)
  })

  it('allows escalated → accepted (new responder accepts)', () => {
    expect(isValidDispatchTransition('escalated', 'accepted')).toBe(true)
  })

  it('allows escalated → declined (new responder declines)', () => {
    expect(isValidDispatchTransition('escalated', 'declined')).toBe(true)
  })

  it('allows escalated → needs_admin (second escalation cap reached)', () => {
    expect(isValidDispatchTransition('escalated', 'needs_admin')).toBe(true)
  })

  it('denies needs_admin → accepted (terminal state)', () => {
    expect(isValidDispatchTransition('needs_admin', 'accepted')).toBe(false)
  })

  it('denies needs_admin → escalated (terminal state)', () => {
    expect(isValidDispatchTransition('needs_admin', 'escalated')).toBe(false)
  })
})

describe('lifeSafetyFromOps', () => {
  const calm = { peopleTrapped: false, peopleInjured: false }

  it('reads a report nobody joined anything into as it is', () => {
    expect(lifeSafetyFromOps({ triage: calm })).toBeUndefined()
    expect(lifeSafetyFromOps({ triage: calm, joined: {} })).toBeUndefined()
    expect(lifeSafetyFromOps(undefined)).toBeUndefined()
  })

  it('keeps the worst that anyone said, also when the first report said nothing', () => {
    const joined = {
      r2: {
        triage: { ...calm, peopleTrapped: true, peopleNeedingHelp: 3, peoplePosition: 'roof' },
      },
      r3: { triage: { ...calm, peopleNeedingHelp: 2, peoplePosition: 'ground_floor' } },
      r4: { severity: 'high' },
    }
    const worst = { trapped: true, injured: false, peopleNeedingHelp: 3, peoplePosition: 'roof' }
    expect(lifeSafetyFromOps({ triage: calm, joined })).toEqual(worst)
    expect(lifeSafetyFromOps({ joined })).toEqual(worst)
  })

  it('says every reason once, and only the first caller can be said to be there', () => {
    const joined = {
      r2: { triage: { ...calm, urgencyReason: 'Water is rising', reporterOnScene: true } },
      r3: { triage: { ...calm, urgencyReason: 'No boat' } },
    }
    expect(
      lifeSafetyFromOps({ triage: { ...calm, urgencyReason: 'Water is rising' }, joined }),
    ).toEqual({ trapped: false, injured: false, urgencyReason: 'Water is rising. No boat' })
  })
})
