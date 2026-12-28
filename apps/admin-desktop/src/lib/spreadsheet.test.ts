import { expect, it } from 'vitest'
import { toIncident } from './incidents'
import { toSpreadsheet } from './spreadsheet'

const row = (description: string) =>
  toSpreadsheet([toIncident('i1', { reportType: 'fire', status: 'closed', description })])

it('writes one line per incident in plain words', () => {
  const lines = row('May sunog').trim().split('\r\n')
  expect(lines).toHaveLength(2)
  expect(lines[1]).toContain('"Fire"')
  expect(lines[1]).toContain('"Closed"')
})

it('keeps quotes and commas inside one cell', () => {
  expect(row('She said "help", then hung up')).toContain('"She said ""help"", then hung up"')
})

it('never lets a citizen put a formula in the office spreadsheet', () => {
  expect(row('=HYPERLINK("http://bad")')).toContain(`"'=HYPERLINK(`)
})
