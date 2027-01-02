import { expect, it } from 'vitest'
import { warningDetails, warningHeadline, warningLines } from './warning-details'

const at = (text: string) => new Date(`${text}+08:00`).getTime()
const lines = (data: Record<string, unknown>, language: 'en' | 'fil' = 'en') =>
  warningLines(warningDetails(data), language)

it('says for which barangays an order is, in both languages', () => {
  const two = { barangays: ['Lag-on', 'Bagasbas'] }
  expect(warningHeadline('Evacuation order. Leave now', two, 'en')).toBe(
    'Evacuation order. Only Lag-on, Bagasbas: leave now',
  )
  expect(warningHeadline('Utos na lumikas. Umalis na', two, 'fil')).toBe(
    'Utos na lumikas. Para lang sa mga taga-Lag-on, Bagasbas: umalis na',
  )
  expect(warningHeadline('Babala sa baha', two, 'fil')).toMatch(/: sa Lag-on, Bagasbas lang$/)
  expect(warningHeadline('Flood warning', { barangays: [] }, 'en')).toBe('Flood warning')
  expect(lines({ affectedBarangayIds: two.barangays })).toEqual({})
})

it('counts them in the title when they are many, and names them under it', () => {
  const affectedBarangayIds = ['A', 'B', 'C', 'D']
  const many = { barangays: affectedBarangayIds }
  expect(warningHeadline('Flood warning', many, 'en')).toBe('Flood warning: only 4 barangays')
  expect(warningHeadline('Babala sa baha', many, 'fil')).toMatch(/: 4 barangay lang$/)
  expect(lines({ affectedBarangayIds })).toEqual({ where: 'A, B, C, D' })
  expect(lines({ affectedBarangayIds }, 'fil')).toEqual({ where: 'A, B, C, D' })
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
    'Mula Lunes, Ene 4, 6:00 AM hanggang Martes, Ene 5, 5:00 PM',
  )
})

it('has no lines for a warning that says nothing more, or is not readable', () => {
  expect(lines({})).toEqual({})
  expect(lines({ affectedBarangayIds: 'Lag-on', effectiveUntil: 'soon', roadName: 7 })).toEqual({})
})

it('speaks to somebody whose barangay is named', () => {
  const two = { barangays: ['Lag-on', 'Gaboc'] }
  expect(warningHeadline('Evacuation order. Leave now', two, 'en', 'Gaboc')).toBe(
    'Evacuation order. Gaboc, this is for you: leave now',
  )
  expect(warningHeadline('Utos na lumikas. Umalis na', two, 'fil', 'Gaboc')).toBe(
    'Utos na lumikas. Taga-Gaboc, para sa iyo ito: umalis na',
  )
  expect(warningHeadline('Flood warning', two, 'en', 'Gaboc')).toBe(
    'Flood warning: Gaboc, your barangay',
  )
  expect(warningHeadline('Babala sa baha', two, 'fil', 'Gaboc')).toBe(
    'Babala sa baha: sa Gaboc, ang barangay mo',
  )
  // Not theirs: it names whom it is for, as before.
  expect(warningHeadline('Flood warning', two, 'en', 'Bagasbas')).toMatch(/only Lag-on, Gaboc$/)
})
