import { expect, it } from 'vitest'
import { loudness } from './alarm'

it('starts soft, and is as loud as it gets after four seconds and from then on', () => {
  expect(loudness(0)).toBeLessThan(loudness(4) / 5)
  expect(loudness(2)).toBeGreaterThan(loudness(0))
  expect(loudness(60)).toBe(loudness(4))
})
