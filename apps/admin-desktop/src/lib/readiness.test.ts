import { expect, it } from 'vitest'
import { toResponder } from './incidents'
import type { OfficeAccount } from './offices'
import { gapsOf } from './readiness'

const account = (uid: string, more: Partial<OfficeAccount> = {}): OfficeAccount => ({
  ...{ uid, role: 'municipal_admin', name: uid, agencyId: '', townId: 'daet' },
  ...{ active: true, paused: false, ...more },
})
const person = (uid: string, more: object = {}) =>
  toResponder(uid, {
    ...{ municipalityId: 'daet', accountStatus: 'active', hasFcmToken: true, ...more },
  })
const ready = { hotline: '(054) 721-1216', shelters: [{}] }
const texts = (...args: Parameters<typeof gapsOf>) => gapsOf(...args).map(({ text }) => text)

it('finds nothing in a town that is ready', () => {
  const offices = [account('ana'), account('ben')]
  expect(
    texts('daet', ready, { offices, responders: [person('cara')], townsSeen: { daet: 1 } }),
  ).toEqual([])
})

it('says all that is missing, and does not count what belongs to others', () => {
  const offices = [
    account('ana', { townId: 'labo' }),
    account('ben', { active: false, paused: true }),
    account('fina', { role: 'agency_admin' }),
  ]
  const responders = [
    person('dan', { municipalityId: 'labo' }),
    person('eva', { accountStatus: 'suspended' }),
  ]
  expect(
    texts('daet', { hotline: '', shelters: [] }, { offices, responders, townsSeen: {} }),
  ).toEqual([
    'Nobody has an office account',
    'No hotline for citizens',
    'No responders yet',
    'No evacuation center',
  ])
})

it('counts who the app cannot ring', () => {
  const responders = [person('cara'), person('dan', { hasFcmToken: false })]
  expect(
    texts('daet', ready, { offices: [account('ana')], responders, townsSeen: undefined }),
  ).toEqual([
    'Only one person has an office account',
    '1 of 2 responders cannot be rung by the app',
  ])
})

it('says when nobody of the town has ever opened the app', () => {
  const known = { offices: [account('ana'), account('ben')], responders: [person('cara')] }
  expect(texts('daet', ready, { ...known, townsSeen: { labo: 1 } })).toEqual([
    'Nobody there has opened this app yet',
  ])
  // Not known yet is not the same as never.
  expect(texts('daet', ready, { ...known, townsSeen: undefined })).toEqual([])
})
