import { expect, it } from 'vitest'
import { helpLine, helpNeeded } from './help-needed'
import { toIncident, type Incident } from './incidents'

const MIN = 60_000
const NOW = 100 * MIN
const said = (is: string, at = NOW - 5 * MIN) => ({ is, at, question: 'q' })
const incident = (askedAll: object, more: object = {}) =>
  toIncident('r1', { status: 'verified', ...more, askedAll })
const line = (askedAll: object, lifeSafety?: Incident['lifeSafety']) =>
  helpLine({ ...incident(askedAll), ...(lifeSafety && { lifeSafety }) }, NOW)

it('is over only when every single person says so', () => {
  expect(helpNeeded(incident({ a: said('no'), b: said('no') }))).toBe('over')
  expect(helpNeeded(incident({ a: said('no'), b: said('yes') }))).toBe('needed')
  for (const is of ['waiting', 'called', 'unknown', 'wrote']) {
    expect(helpNeeded(incident({ a: said('no'), b: said(is) }))).toBe('unclear')
    expect(helpNeeded(incident({ a: said(is) }))).toBe('unclear')
  }
  expect(helpNeeded(incident({}))).toBeUndefined()
  expect(helpNeeded(incident({ a: 'yes', b: { is: 'maybe', at: 1 } }))).toBeUndefined()
})

it('is never over where people were hurt or trapped, or while we do not know it yet', () => {
  const over = incident({ a: said('no') })
  const hurt = { ...over, lifeSafety: { trapped: false, injured: true } }
  expect(helpNeeded(hurt)).toBe('unclear')
  expect(helpNeeded({ ...over, lifeSafety: { trapped: true, injured: false } })).toBe('unclear')
  expect(helpNeeded({ ...over, partial: true })).toBe('unclear')
  expect(line({ a: said('no') }, hurt.lifeSafety)).toBe(
    'They say no help is needed, 5 min ago. But people were hurt, so call them',
  )
})

it('says nothing about what is finished, or was opened again after the answer', () => {
  const over = { a: said('no') }
  expect(helpNeeded(incident(over, { status: 'closed' }))).toBeUndefined()
  expect(helpNeeded(incident(over, { status: 'reopened', lastStatusAt: NOW }))).toBeUndefined()
  expect(helpNeeded(incident(over, { status: 'reopened', lastStatusAt: 1 }))).toBe('over')
})

it('says how many say what, how many are silent, and when', () => {
  expect(line({ a: said('no') })).toBe('They say no help is needed, 5 min ago')
  expect(line({ a: said('no'), b: said('no', 1) })).toBe('All 2 say no help is needed, 5 min ago')
  expect(line({ a: said('no'), b: said('waiting', 1) })).toBe(
    '1 of 2 says no help is needed, 1 did not answer, 5 min ago',
  )
  expect(line({ a: said('waiting') })).toBe('No answer yet, asked 5 min ago')
  expect(line({ a: said('yes'), b: said('no') })).toBe(
    '1 of 2 still needs help, 1 says no help is needed, 5 min ago',
  )
})

it('believes a call, also where people were hurt, because somebody could ask about them', () => {
  const lifeSafety = { trapped: false, injured: true }
  const over = incident({ a: { ...said('no'), byPhone: true } })
  expect(helpNeeded({ ...over, lifeSafety })).toBe('over')
  expect(helpNeeded({ ...over, partial: true })).toBe('unclear')
  expect(line({ a: { ...said('no'), byPhone: true } }, lifeSafety)).toBe(
    'They say no help is needed, 5 min ago',
  )
})

it('says that nobody picked up, unless somebody was not called yet or has answered', () => {
  const tried = { ...said('waiting'), noPickUpAt: NOW - MIN }
  expect(helpNeeded(incident({ a: tried }))).toBe('unclear')
  expect(line({ a: tried })).toBe('No answer yet, asked 5 min ago. Nobody picked up, 1 min ago')
  expect(line({ a: tried, b: said('no') }, { trapped: true, injured: false })).toMatch(
    /Nobody picked up, 1 min ago\. But people were trapped, so call them again$/,
  )
  expect(line({ a: tried, b: said('called') })).not.toContain('picked up')
  expect(line({ a: { ...tried, is: 'no' } })).not.toContain('picked up')
})
