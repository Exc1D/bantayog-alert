import { expect, it } from 'vitest'
import { warningDetails, warningLines } from './warning-details'

const at = (text: string) => new Date(`${text}+08:00`).getTime()
const lines = (data: Record<string, unknown>, language: 'en' | 'fil' = 'en') =>
  warningLines(warningDetails(data), language)

it('says for which barangays an order is, in both languages', () => {
  const data = { affectedBarangayIds: ['Lag-on', 'Bagasbas'] }
  expect(lines(data)).toEqual({ where: 'Only in Lag-on, Bagasbas' })
  expect(lines(data, 'fil')).toEqual({ where: 'Sa Lag-on, Bagasbas lang' })
})

it('says which road is closed, and until when', () => {
  expect(
    lines({ roadName: ' Maharlika Highway ', effectiveUntil: at('2027-01-03T18:00') }),
  ).toEqual({ where: 'Maharlika Highway', when: 'Until Sun, Jan 3, 6:00 PM' })
})

it('says when there are no classes, and for whom', () => {
  const from = at('2027-01-04T06:00')
  const data = { effectiveFrom: from, affectedSectors: ['public_schools', 'all', 'mars'] }
  expect(lines({ ...data, effectiveUntil: at('2027-01-04T17:00') })).toEqual({
    when: 'From Mon, Jan 4, 6:00 AM until 5:00 PM',
    who: 'For public schools',
  })
  expect(lines({ ...data, effectiveUntil: at('2027-01-05T17:00') }, 'fil').when).toBe(
    'Mula Mon, Jan 4, 6:00 AM hanggang Tue, Jan 5, 5:00 PM',
  )
})

it('has no lines for a warning that says nothing more, or is not readable', () => {
  expect(lines({})).toEqual({})
  expect(lines({ affectedBarangayIds: 'Lag-on', effectiveUntil: 'soon', roadName: 7 })).toEqual({})
})
