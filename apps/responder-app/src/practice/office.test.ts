import { beforeEach, describe, expect, it } from 'vitest'
import type { Update } from '../data/outbox'
import { sosState } from '../job/sos'
import {
  add,
  begin,
  coach,
  endingOf,
  jobOf,
  pressSos,
  readAnswer,
  step,
  type Practice,
} from './office'
import { DRILL_IDS } from './drills'
import type { DrillId } from './patches'

let now = 1_000_000
beforeEach(() => {
  localStorage.clear()
  now = 1_000_000
})

function wait(p: Practice, ms: number): Practice {
  let next = p
  for (const end = now + ms; now < end; ) {
    now += 250
    next = step(next, now)
  }
  return next
}
const tap = (p: Practice, ...updates: Update[]) => wait(add(p, updates, now), 2_000)
const DONE: Update = { kind: 'finish', summary: 'The danger is over' }
const toScene = (drill: DrillId) => {
  const p = tap(begin(drill, now, 'daet'), { kind: 'accept' })
  const going = tap(p, { kind: 'step', to: 'acknowledged' }, { kind: 'step', to: 'en_route' })
  return tap(going, { kind: 'step', to: 'on_scene' })
}

describe('the office in a practice', () => {
  it('goes from the call to the end like the real one', () => {
    const p = toScene('cat')
    expect(jobOf(p).now).toBe('at_scene')
    expect(endingOf(p)).toBeNull()
    expect(endingOf(tap(p, DONE))).toBe('won')
  })

  it('takes "no" for an answer', () => {
    const no: Update = { kind: 'decline', reason: 'No vehicle' }
    expect(endingOf(tap(begin('cat', now), no))).toBe('said_no')
  })

  it('moves the place once', () => {
    const start = begin('carabao', now, 'daet')
    const p = wait(toScene('carabao'), 5_000)
    expect(p.job.news?.what).toEqual(['place'])
    expect(p.job.landmark).not.toBe(start.job.landmark)
    const seen = tap(p, { kind: 'seen', newsAt: p.job.news?.at ?? 0 })
    expect(wait(seen, 10_000).job.news).toBeUndefined()
  })

  it('keeps every tap while the signal is away, and sends it after', () => {
    let p = tap(begin('kite', now), { kind: 'accept' })
    p = tap(p, { kind: 'step', to: 'acknowledged' }, { kind: 'step', to: 'en_route' })
    p = wait(p, 2_000)
    expect(p.lostAt).toBeDefined()
    p = tap(p, { kind: 'step', to: 'on_scene' })
    expect(jobOf(p)).toMatchObject({ stage: 'on_the_way', now: 'at_scene' })
    expect(wait(p, 10_000).job.stage).toBe('at_scene')
  })

  it('gives the patch for more help only when they asked for it', () => {
    const p = toScene('tricycle')
    expect(endingOf(tap(p, DONE))).toBe('forgot')
    const asked = tap(p, { kind: 'backup', reason: 'More people' })
    expect(coach(asked)).toBe('The phone says who is coming. Watch the top of the page.')
    expect(wait(asked, 15_000).job.help).toMatchObject({ state: 'there', who: ['BFP'] })
    expect(endingOf(tap(asked, DONE))).toBe('won')
  })

  it('answers an SOS only after somebody opened it, and after they said that they are safe', () => {
    let p = wait(pressSos(toScene('geese'), now), 2_000)
    expect(sosState(jobOf(p))).toBe('open')
    expect(p.job.sosSeenAt).toBeUndefined()
    p = wait(p, 5_000)
    expect(p.job.sosSeenAt).toBeDefined()
    p = wait(p, 20_000)
    expect(sosState(jobOf(p))).toBe('open')
    p = wait(tap(p, { kind: 'say', text: 'I am safe now' }), 6_000)
    expect(sosState(jobOf(p))).toBe('answered')
    readAnswer(p)
    expect(sosState(jobOf(p))).toBe('none')
    expect(endingOf(tap(p, DONE))).toBe('won')
  })

  it('always has one thing to say, and starts clean', () => {
    for (const id of DRILL_IDS) {
      toScene('carabao')
      expect(coach(begin(id, now))).toBe('Read what and where. Then answer.')
    }
  })
})
