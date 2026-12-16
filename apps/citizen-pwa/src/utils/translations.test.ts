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
    expect(translate('en', 'settings.storageUsage', { used: '1.5', total: 200 })).toBe(
      'Using 1.5 MB of 200 MB',
    )
    expect(translate('en', 'settings.storageUsage', { used: '1.5' })).toBe(
      'Using 1.5 MB of {total} MB',
    )
  })
})
