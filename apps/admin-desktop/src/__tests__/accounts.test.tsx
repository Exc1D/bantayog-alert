import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toOffice } from '../lib/offices'
import { AGENCY, live, open, person, PROVINCE, team, TOWN } from './office'

const data = vi.hoisted<{ live: unknown; offices: unknown[]; user: unknown; factors: unknown[] }>(
  () => ({ live: {}, offices: [], user: null, factors: [] }),
)
const call = vi.hoisted(() => vi.fn<(name: string, payload: unknown) => Promise<unknown>>())
const sendLink = vi.hoisted(() => vi.fn<(auth: unknown, email: string) => Promise<void>>())
const enroll = vi.hoisted(() => vi.fn<() => Promise<void>>())

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('firebase/functions', () => ({
  httpsCallable: (_: unknown, name: string) => (payload: unknown) =>
    call(name, payload).then((result) => ({ data: result })),
}))
vi.mock('firebase/firestore', async (actual) => ({
  ...(await actual<typeof import('firebase/firestore')>()),
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
}))
vi.mock('firebase/auth', () => ({
  sendPasswordResetEmail: sendLink,
  sendEmailVerification: vi.fn(() => Promise.resolve()),
  multiFactor: () => ({
    enrolledFactors: data.factors,
    getSession: () => Promise.resolve('session'),
    enroll,
  }),
  TotpMultiFactorGenerator: {
    generateSecret: () =>
      Promise.resolve({
        secretKey: 'ABCD',
        generateQrCodeUrl: () => 'otpauth://totp/x?secret=ABCD',
      }),
    assertionForEnrollment: (_: unknown, code: string) => code,
  },
}))
vi.mock('@bantayog/shared-ui', () => ({
  useAuth: () => ({ user: data.user, signOut: () => Promise.resolve() }),
}))
vi.mock('../data/LiveData', () => ({ useLive: () => data.live }))
vi.mock('../data/useLiveQuery', () => ({
  useLiveQuery: () => ({ items: data.offices, ready: true, failed: false }),
}))
vi.mock('../screens/incidents/IncidentMap', () => ({ default: () => null }))
vi.mock('../screens/incidents/PlaceMap', () => ({ default: () => null }))

const button = (name: string | RegExp) => screen.findByRole('button', { name })
const sent = (name: string) => call.mock.calls.find(([one]) => one === name)?.[1]

beforeEach(() => {
  call.mockReset().mockResolvedValue({ uid: 'new', wasOn: true })
  sendLink.mockReset().mockResolvedValue()
  enroll.mockReset().mockResolvedValue()
  data.user = null
  data.factors = []
  data.offices = []
})

describe('the people of an office', () => {
  it('adds a responder with an email, and sends the link that opens the account', async () => {
    data.live = live(AGENCY, { responders: [] })
    const { user } = open('/responders')
    await user.click((await screen.findAllByRole('button', { name: /Add a responder/ }))[0]!)
    const dialog = await screen.findByRole('dialog')
    // An agency adds only its own people, in its own town.
    expect(within(dialog).queryByRole('combobox')).toBeNull()
    await user.type(within(dialog).getByLabelText('Full name'), 'Ana Reyes')
    await user.type(within(dialog).getByLabelText('Mobile number'), '0917 123 4567')
    expect(within(dialog).getByText('Write their email. They sign in with it.')).toBeVisible()
    await user.type(within(dialog).getByLabelText('Email'), 'Ana@Example.com')
    await user.click(within(dialog).getByRole('button', { name: 'Add responder' }))
    expect(await screen.findByText(/We sent a link to ana@example.com/)).toBeVisible()
    expect(sent('createResponder')).toMatchObject({
      displayName: 'Ana Reyes',
      email: 'ana@example.com',
      phone: '+639171234567',
      agencyId: 'bfp',
      municipalityId: 'daet',
    })
    expect(sendLink).toHaveBeenCalledWith(expect.anything(), 'ana@example.com')
  })

  it('says so when the account was made but the email did not go', async () => {
    sendLink.mockRejectedValue(new Error('down'))
    data.live = live(AGENCY, { responders: [] })
    const { user } = open('/responders')
    await user.click((await screen.findAllByRole('button', { name: /Add a responder/ }))[0]!)
    await user.type(await screen.findByLabelText('Full name'), 'Ana')
    await user.type(screen.getByLabelText('Mobile number'), '09171234567')
    await user.type(screen.getByLabelText('Email'), 'ana@example.com')
    await user.click(await button('Add responder'))
    expect(await screen.findByText(/was added, but the email did not go/)).toBeVisible()
  })

  it('sends only what changed, and warns before it signs someone out', async () => {
    data.live = live(TOWN, { responders: [person('ana', { email: 'ana@example.com' })] })
    const { user } = open('/responders')
    await user.click(await button(/Account of Responder ana/))
    await user.click(await button('Change details'))
    expect(await button('Save')).toBeDisabled()
    const name = screen.getByLabelText('Full name')
    await user.clear(name)
    await user.type(name, 'Ana Cruz')
    expect(screen.queryByText(/They are signed out/)).toBeNull()
    await user.selectOptions(screen.getByLabelText('Agency'), 'pnp')
    expect(screen.getByText(/They are signed out/)).toBeVisible()
    await user.click(await button('Save'))
    await waitFor(() => {
      expect(sent('updateAccount')).toEqual({
        uid: 'ana',
        displayName: 'Ana Cruz',
        agencyId: 'pnp',
        idempotencyKey: expect.any(String) as string,
      })
    })
    expect(sendLink).not.toHaveBeenCalled()
  })

  it('helps with a forgotten password and a lost phone', async () => {
    data.live = live(TOWN, { responders: [person('ana', { email: 'ana@example.com' })] })
    const { user } = open('/responders')
    await user.click(await button(/Account of Responder ana/))
    await user.click(await button('Send a new password link'))
    expect(await screen.findByText('We sent a password link to ana@example.com.')).toBeVisible()
    await user.click(await button('They lost their phone'))
    expect(await screen.findByText(/can set up the sign-in code on a new phone/)).toBeVisible()
    expect(sent('resetUserTotp')).toMatchObject({ uid: 'ana' })
  })

  it('says what somebody can do, also for an old account without an email', async () => {
    data.live = live(AGENCY, { responders: [person('ana', { skills: ['medical'] })] })
    const { user } = open('/responders')
    expect(await screen.findByText(/Medic/)).toBeVisible()
    await user.click(await button(/Account of Responder ana/))
    await user.click(await button('Change details'))
    expect(screen.getByRole('checkbox', { name: /^Medic/ })).toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: /^Water rescue/ }))
    await user.click(await button('Save'))
    await waitFor(() => {
      expect(sent('updateAccount')).toEqual({
        ...{ uid: 'ana', specializations: ['medical', 'water'] },
        idempotencyKey: expect.any(String) as string,
      })
    })
  })

  it('asks for an email when an old account has none', async () => {
    data.live = live(TOWN, { responders: [person('ana')] })
    const { user } = open('/responders')
    await user.click(await button(/Account of Responder ana/))
    expect(await button('Send a new password link')).toBeDisabled()
    expect(screen.getByText(/This account has no email yet/)).toBeVisible()
  })
})

describe('the offices, for the province', () => {
  const office = (uid: string, doc: Record<string, unknown>) =>
    toOffice(uid, { role: 'municipal_admin', municipalityId: 'daet', ...doc })

  beforeEach(() => {
    data.live = live(PROVINCE, {})
    data.offices = [
      office('a', { displayName: 'Me', role: 'provincial_superadmin' }),
      office('chief', { displayName: 'Chief', email: 'chief@example.com' }),
      office('gone', { displayName: 'Gone', status: 'revoked' }),
    ]
  })

  it('shows who may use the app, and never lets anyone close their own account', async () => {
    open('/offices')
    expect(await screen.findByText('Chief')).toBeVisible()
    expect(screen.getByText('This is you')).toBeVisible()
    expect(screen.queryByText('Gone')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Account of Me' })).toBeNull()
  })

  it('adds an agency admin with the agency and the town', async () => {
    const { user } = open('/offices')
    await user.click(await button(/Add an office account/))
    expect(screen.getByText('Choose what kind of office.')).toBeVisible()
    await user.selectOptions(screen.getByLabelText('Kind of office'), 'agency_admin')
    await user.type(screen.getByLabelText('Full name'), 'Fire Chief')
    await user.type(screen.getByLabelText('Email'), 'fire@example.com')
    await user.type(screen.getByLabelText('Mobile number'), '09171234567')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Agency' }), 'bfp')
    await user.selectOptions(screen.getByLabelText('Town they work in'), 'labo')
    await user.click(await button('Add account'))
    await waitFor(() => {
      expect(sent('createUser')).toMatchObject({
        role: 'agency_admin',
        agencyId: 'bfp',
        municipalityId: 'labo',
      })
    })
  })

  it('pauses an office account', async () => {
    const { user } = open('/offices')
    await user.click(await button('Account of Chief'))
    await user.click(await button('Pause the account'))
    expect(await screen.findByText('Chief is paused.')).toBeVisible()
    expect(sent('suspendUser')).toMatchObject({ uid: 'chief' })
  })

  it('does not cut off a responder who is out, and leads to the incident instead', async () => {
    data.live = live(TOWN, {
      responders: [person('ana', { name: 'Ana' })],
      teams: [team({ status: 'on_scene' })],
    })
    const { user } = open('/responders')
    await user.click(await button('Account of Ana'))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/^Ana .*scene/)).toBeVisible()
    expect(dialog.queryByRole('button', { name: /Pause|Remove/ })).toBeNull()
    expect(dialog.getByRole('link', { name: 'Open the incident' })).toHaveAttribute(
      'href',
      '/incidents/i1',
    )
  })

  it('adds an agency', async () => {
    const { user } = open('/offices')
    await user.click(await button(/Add an agency/))
    await user.selectOptions(screen.getByLabelText('Kind of agency'), 'BFP')
    await user.selectOptions(screen.getByLabelText('Where it works'), 'labo')
    await user.type(screen.getByLabelText(/^Name/), 'BFP Labo')
    await user.type(screen.getByLabelText(/^Phone number/), '721')
    expect(screen.getByText(/Write the full phone number/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.type(screen.getByLabelText(/^Phone number/), ' 0911 054')
    await user.click(await button('Save'))
    await waitFor(() => {
      expect(sent('saveAgency')).toMatchObject({
        displayName: 'BFP Labo',
        shortCode: 'BFP',
        municipalityId: 'labo',
        contactPhone: '721 0911 054',
      })
    })
  })
})

describe('the sign-in code', () => {
  const ask = /You need a sign-in code/

  it('is asked for until it is set up', async () => {
    data.live = live(TOWN, {})
    data.user = { uid: 'a', email: 'me@example.com' }
    const { user } = open('/responders')
    expect(await screen.findByText(ask)).toBeVisible()
    await user.click(await button('Set it up'))
    await user.click(await button('I have it. Show the code'))
    expect(await screen.findByRole('img', { name: /Code to scan/ })).toBeVisible()
    await user.type(screen.getByLabelText(/The 6 numbers/), '123456')
    await user.click(await button('Finish'))
    expect(await screen.findByText(/Sign in once more/)).toBeVisible()
    expect(enroll).toHaveBeenCalledWith('123456', 'Authenticator app')
  })

  it('says what is wrong with a code', async () => {
    enroll.mockRejectedValue(
      Object.assign(new Error('x'), { code: 'auth/invalid-verification-code' }),
    )
    data.live = live(TOWN, {})
    data.user = { uid: 'a', email: 'me@example.com' }
    const { user } = open('/responders')
    await user.click(await button('Set it up'))
    await user.click(await button('I have it. Show the code'))
    await user.type(await screen.findByLabelText(/The 6 numbers/), '000000')
    await user.click(await button('Finish'))
    expect(await screen.findByText(/The code is wrong or too old/)).toBeVisible()
  })

  it('is not asked for again', async () => {
    data.live = live(TOWN, {})
    data.user = { uid: 'a' }
    data.factors = [{ factorId: 'totp' }]
    open('/responders')
    expect(await screen.findByRole('heading', { name: 'Responders' })).toBeVisible()
    expect(screen.queryByText(ask)).toBeNull()
  })
})
