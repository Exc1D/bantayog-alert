import { expect, it } from 'vitest'
import { toIncident } from './incidents'
import { saysNow, stillGoingLine } from './says-now'

const MIN = 60_000
const NOW = 100 * MIN
const said = (is: boolean, at = NOW - 5 * MIN) => ({ is, at })
const incident = (stillGoing: object, more: object = {}) =>
  toIncident('r1', { status: 'verified', ...more, stillGoing })
const line = (stillGoing: object) => {
  const { stillGoing: says } = incident(stillGoing)
  return says && stillGoingLine(says, NOW)
}

it('is over only when everybody who answered says so', () => {
  expect(saysNow(incident({ a: said(false), b: said(false) }))).toBe('over')
  expect(saysNow(incident({ a: said(false), b: said(true) }))).toBe('still')
  expect(saysNow(incident({}))).toBeUndefined()
  expect(saysNow(incident({ a: 'yes', b: { is: 'no', at: 1 } }))).toBeUndefined()
})

it('says nothing about what is finished, or was opened again after the answer', () => {
  const over = { a: said(false) }
  expect(saysNow(incident(over, { status: 'closed' }))).toBeUndefined()
  expect(saysNow(incident(over, { status: 'reopened', lastStatusAt: NOW }))).toBeUndefined()
  expect(saysNow(incident(over, { status: 'reopened', lastStatusAt: 1 }))).toBe('over')
})

it('says how many say what, and when', () => {
  expect(line({ a: said(false) })).toBe('They say it is over, 5 min ago')
  expect(line({ a: said(false), b: said(false, 1) })).toBe('All 2 say it is over, 5 min ago')
  expect(line({ a: said(true) })).toBe('They say it still happens, 5 min ago')
  expect(line({ a: said(true), b: said(false) })).toBe(
    '1 person says it still happens, 1 says it is over, 5 min ago',
  )
})
