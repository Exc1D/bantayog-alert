import { expect, it } from 'vitest'
import type { AlertDoc } from '@bantayog/shared-types'
import { translate } from '../utils/translations.js'
import { changedWhen, sentWhen, versionOf } from './sent-when.js'

const alert: AlertDoc = {
  ...{ id: 'a', title: 'Flood', body: 'Go up', severity: 'high', publishedAt: 0, publishedBy: '' },
}

it('shows a changed warning as new to somebody who read it before', () => {
  const changed = { ...alert, changedAt: 60_000 }
  expect(versionOf(changed)).not.toBe(versionOf(alert))
  const say: Parameters<typeof sentWhen>[1] = (key, vars) => translate('en', key, vars)
  expect(sentWhen(alert, say, 120_000)).toBe('2m ago')
  expect(changedWhen(alert, say, 120_000)).toBeNull()
  expect(changedWhen(changed, say, 120_000)).toBe('Changed 1 minute ago. Read it again.')
})
