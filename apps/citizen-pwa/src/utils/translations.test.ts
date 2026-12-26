import { describe, expect, it } from 'vitest'
import { MESSAGES, translate, type MessageKey } from './translations.js'

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('translations', () => {
  it('gives every English message a non-empty Filipino one with the same placeholders', () => {
    for (const key of Object.keys(MESSAGES.en) as MessageKey[]) {
      const fil = MESSAGES.fil[key]
      expect(fil.trim(), key).not.toBe('')
      expect(placeholders(fil), key).toEqual(placeholders(MESSAGES.en[key]))
    }
  })

  it('translates a key into the chosen language', () => {
    expect(translate('en', 'settings.title')).toBe('Settings')
    expect(translate('fil', 'settings.title')).toBe('Mga Setting')
  })

  it('fills placeholders and leaves unknown ones visible', () => {
    expect(translate('en', 'profile.ready.bag', { count: 3, total: 12 })).toBe(
      'Go-bag: 3 of 12 packed.',
    )
    expect(translate('en', 'profile.ready.bag', { count: 3 })).toBe('Go-bag: 3 of {total} packed.')
  })
})
