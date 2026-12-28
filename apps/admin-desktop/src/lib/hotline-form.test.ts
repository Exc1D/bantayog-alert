import { describe, it, expect } from 'vitest'
import { normalizeHotlineForm, validateHotlineForm } from './hotline-form'

describe('validateHotlineForm', () => {
  it('accepts a valid label and hotline', () => {
    expect(
      validateHotlineForm({ mdrrmoLabel: 'Daet MDRRMO', mdrrmoHotline: '(054) 721-1216' }),
    ).toEqual({})
  })

  it('accepts whitespace-padded valid values', () => {
    expect(
      validateHotlineForm({ mdrrmoLabel: '  Daet MDRRMO  ', mdrrmoHotline: ' (054) 721-1216 ' }),
    ).toEqual({})
  })

  it('accepts an international-format hotline', () => {
    expect(
      validateHotlineForm({ mdrrmoLabel: 'Daet MDRRMO', mdrrmoHotline: '+63 917 555 1234' }),
    ).toEqual({})
  })

  it('flags an empty label', () => {
    const errors = validateHotlineForm({ mdrrmoLabel: '   ', mdrrmoHotline: '(054) 721-1216' })
    expect(errors.mdrrmoLabel).toBeTruthy()
  })

  it('flags punctuation-only hotlines', () => {
    for (const hotline of ['(((((((', '+------', '--- ---']) {
      const errors = validateHotlineForm({ mdrrmoLabel: 'Daet MDRRMO', mdrrmoHotline: hotline })
      expect(errors.mdrrmoHotline, `expected ${JSON.stringify(hotline)} to be flagged`).toBeTruthy()
    }
  })

  it('normalizes values before validation', () => {
    expect(
      normalizeHotlineForm({ mdrrmoLabel: '  Daet MDRRMO  ', mdrrmoHotline: ' 1234567 ' }),
    ).toEqual({
      mdrrmoLabel: 'Daet MDRRMO',
      mdrrmoHotline: '1234567',
    })
  })
})
