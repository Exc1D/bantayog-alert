import { describe, it, expect } from 'vitest'
import { translate } from '../utils/translations.js'
import { WHILE_YOU_WAIT } from './while-you-wait.js'

const REPORT_TYPES = [
  'flood',
  'fire',
  'earthquake',
  'typhoon',
  'landslide',
  'storm_surge',
  'medical',
  'accident',
  'structural',
  'security',
  'other',
] as const

describe('WHILE_YOU_WAIT', () => {
  it.each(REPORT_TYPES)('gives %s a short list a frightened person can read', (type) => {
    const tips = WHILE_YOU_WAIT[type]
    expect(tips.length).toBeGreaterThan(0)
    expect(tips.length).toBeLessThanOrEqual(4)
    // Filipino runs longer than English; both must stay readable on a small screen.
    for (const tip of tips) {
      expect(translate('en', tip).length).toBeLessThanOrEqual(140)
      expect(translate('fil', tip).length).toBeLessThanOrEqual(140)
    }
  })
})
