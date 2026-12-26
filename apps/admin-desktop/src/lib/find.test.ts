import { describe, expect, it } from 'vitest'
import { matches } from './find'

describe('finding things', () => {
  it('finds floods by the word people use, not houses', () => {
    expect(matches('Flood flood Daet Malalim na ang tubig', 'baha')).toBe(true)
    expect(matches('Fire fire Daet Malapit sa bahay namin', 'baha')).toBe(false)
    expect(matches('Fire fire Daet Malapit sa bahay namin', 'bahay')).toBe(true)
  })

  it('takes the words in any order, and only the start of each', () => {
    expect(matches('Fire, Barangay II, Daet', 'daet fi')).toBe(true)
    expect(matches('Fire, Barangay II, Daet', 'labo fi')).toBe(false)
    expect(matches('Damaged building', 'mage')).toBe(false)
  })

  it('finds a phone number typed with or without spaces', () => {
    expect(matches('Ana Reyes 09175550111', '0917 555')).toBe(true)
  })
})
