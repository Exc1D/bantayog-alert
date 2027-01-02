import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RollCall } from '@bantayog/shared-validators'
import { canBeSent, type Responder } from '../lib/incidents'
import { AGENCY, live, open, person, PROVINCE, team, TOWN } from './office'

const data = vi.hoisted<{ live: unknown }>(() => ({ live: {} }))
const call = vi.hoisted(() => vi.fn<(name: string, payload: unknown) => Promise<unknown>>())
const ringing = vi.hoisted(() => vi.fn())

vi.mock('../app/firebase', () => ({ db: {}, auth: {}, functions: {} }))
vi.mock('firebase/functions', () => ({
  httpsCallable: (_: unknown, name: string) => (payload: unknown) =>
    call(name, payload).then((result) => ({ data: result })),
}))
vi.mock('firebase/auth', () => ({ multiFactor: () => ({ enrolledFactors: [{}] }) }))
vi.mock('@bantayog/shared-ui', () => ({
  useAuth: () => ({ user: null, signOut: () => Promise.resolve() }),
}))
vi.mock('../data/LiveData', () => ({
  useLive: () => data.live,
  within: () => [],
  DISPATCH_FIELDS: {},
}))
vi.mock('../data/useClosedRoads', () => ({ useClosedRoads: () => [] }))
vi.mock('../data/useLiveQuery', () => ({
  useLiveQuery: () => ({ items: [], ready: true, failed: false }),
}))
vi.mock('../data/useAlarm', () => ({
  useAlarm: (keys: string[]) => {
    ringing(keys)
    return { quietUntil: 0, blocked: false, turnOn: vi.fn(), quietForAWhile: vi.fn() }
  },
}))
vi.mock('../screens/incidents/IncidentMap', () => ({ default: () => null }))

const AT = Date.now() - 60_000
const button = (name: string | RegExp) => screen.findByRole('button', { name })
const sent = (name: string) => call.mock.calls.filter(([one]) => one === name).map(([, x]) => x)
const rollCall = (more: Partial<RollCall> = {}): RollCall => ({
  ...{ id: 'c1', kind: 'safe', words: '', office: 'Daet MDRRMO', at: AT, asked: 3 },
  ...more,
})
const said = (text: string, more: Partial<RollCall> = {}) =>
  rollCall({ answer: { text, at: AT, gotAt: AT }, ...more })
const people = (...list: [uid: string, more: Partial<Responder>][]) =>
  list.map(([uid, more]) => person(uid, more))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  ringing.mockClear()
  call.mockReset().mockResolvedValue({ asked: 2, silent: 1 })
})

describe('asking everyone at once', () => {
  it('rings who is meant, and says whose phone stayed silent', async () => {
    data.live = live(TOWN, {
      responders: people(
        ['ana', {}],
        ['ben', { availability: 'off_duty' }],
        ['cara', { availability: 'off_duty' }],
        ['dan', { paused: true, active: false }],
      ),
      teams: [team({ responderUid: 'ana' })],
    })
    const { user } = open('/responders')
    await user.click(await button('Ask everyone'))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('Choose what to ask.')).toBeVisible()
    await user.click(dialog.getByLabelText(/Can you come to work now/))
    await user.selectOptions(dialog.getByLabelText('Who?'), 'off_duty')
    await user.type(dialog.getByLabelText(/Where to come/), 'The town hall')
    await user.click(dialog.getByRole('button', { name: 'Ring 2 phones' }))
    await screen.findByText('1 phone rang. 1 did not: call those people.')
    expect(sent('rollCall')).toEqual([
      expect.objectContaining({ kind: 'come', who: 'off_duty', words: 'The town hall' }),
    ])
  })

  it('cannot tell them nothing', async () => {
    data.live = live(AGENCY, {})
    const { user } = open('/responders')
    await user.click(await button('Ask everyone'))
    const dialog = within(await screen.findByRole('dialog'))
    await user.click(dialog.getByLabelText(/Tell them something/))
    expect(dialog.getByRole('button', { name: 'Ring 2 phones' })).toBeDisabled()
    expect(dialog.getByText('Write what they have to know.')).toBeVisible()
  })

  it('lets the province ask one town', async () => {
    data.live = live(PROVINCE, { responders: people(['ana', {}], ['ben', { townId: 'labo' }]) })
    const { user } = open('/responders')
    await user.click(await button('Ask everyone'))
    const dialog = within(await screen.findByRole('dialog'))
    await user.selectOptions(dialog.getByLabelText('Town'), 'labo')
    await user.click(dialog.getByLabelText(/Are you safe/))
    await user.click(dialog.getByRole('button', { name: 'Ring 1 phone' }))
    await waitFor(() => {
      expect(sent('rollCall')).toEqual([expect.objectContaining({ townId: 'labo' })])
    })
  })

  it('shows what they said, and rings again only who did not answer', async () => {
    data.live = live(TOWN, {
      responders: people(
        ['ana', { calls: [said('I am safe')] }],
        ['ben', { calls: [rollCall({ noRing: true })] }],
        ['cara', { calls: [rollCall()] }],
      ),
      teams: [team({ responderUid: 'cara' })],
    })
    const { user } = open('/responders')
    const card = within(await screen.findByRole('region', { name: 'What you asked everyone' }))
    expect(card.getByText(/1 of 3 answered. Daet MDRRMO/)).toBeVisible()
    expect(card.getByText('Responder ana')).toBeVisible()
    expect(card.getByText('Their phone did not ring.')).toBeVisible()
    expect(card.getByText('On an incident now, use the radio')).toBeVisible()
    await user.click(card.getByRole('button', { name: 'Ring them again' }))
    expect(sent('ringAgain')).toEqual([expect.objectContaining({ callId: 'c1' })])
  })
})

describe('what they said', () => {
  it('stays when something else is asked, and says what nobody can see any more', async () => {
    const come = rollCall({ id: 'c2', kind: 'come', at: AT + 1, asked: 5 })
    const coming = { ...come, answer: { text: 'In 15 minutes', at: AT, gotAt: AT } }
    data.live = live(TOWN, {
      responders: people(
        ['ana', { calls: [rollCall(), coming], availability: 'off_duty', agencyId: 'mdrrmo' }],
        ['ben', { calls: [rollCall()] }],
        ['cara', { calls: [said('I need help', { settledAt: AT, settledBy: 'BFP' })] }],
      ),
    })
    const { user } = open('/responders')
    const card = within(await screen.findByRole('region', { name: 'What you asked everyone' }))
    expect(card.getByText(/1 of 5 answered/)).toHaveTextContent(/, 4 were asked something newer/)
    await user.click(card.getByText('Are you safe?'))
    expect(card.getByText(/1 of 3 answered/)).toBeVisible()
    expect(card.getByText(/^Responder cara, by BFP, \d/)).toBeVisible()
    await user.click(card.getByRole('button', { name: 'Put on duty' }))
    expect(sent('bulkAvailabilityOverride')).toHaveLength(1)
  })

  it('does not tell another office that answers are missing', async () => {
    const calls = [rollCall({ office: 'Bureau of Fire Protection', asked: 9 })]
    data.live = live(TOWN, { responders: people(['ana', { calls }]) })
    open('/responders')
    await screen.findByText('Are you safe?')
    expect(screen.queryByText(/asked something newer/)).toBeNull()
  })

  it('opens the newest question of this office, and not the one of another', async () => {
    const calls = [rollCall(), rollCall({ id: 'c2', kind: 'test', office: 'BFP', at: AT + 1 })]
    data.live = live(TOWN, { responders: people(['ana', { calls }]) })
    open('/responders')
    const mine = (await screen.findByText('Are you safe?')).closest('details')
    expect(mine).toHaveAttribute('open')
    expect(screen.getByText(/This is a test/).closest('details')).not.toHaveAttribute('open')
  })
})

describe('one of our own who needs help', () => {
  const inNeed = people(['ana', { calls: [said('I need help')] }])

  it.each([TOWN, AGENCY, PROVINCE])(
    'is on every page of each office, and rings ($level)',
    async (scope) => {
      data.live = live(scope, { responders: inNeed })
      const { user } = open('/incidents')
      expect(await screen.findByRole('alert')).toHaveTextContent('Responder ana needs help.')
      expect(ringing).toHaveBeenLastCalledWith([`help:ana:${String(AT)}`])
      await user.click(await button('Call and answer'))
      expect(ringing).toHaveBeenLastCalledWith([])
      const dialog = within(await screen.findByRole('dialog'))
      expect(dialog.getByRole('link', { name: /Call Responder ana/ })).toBeVisible()
      await user.click(dialog.getByRole('button', { name: /We reached them/ }))
      expect(sent('settleRollCall')).toEqual([expect.objectContaining({ responderUid: 'ana' })])
    },
  )

  it('leaves room for the incidents when many need help', async () => {
    const late = said('I need help', { answer: { text: 'I need help', at: AT, gotAt: AT + 9 } })
    const many = people(['ana', { calls: [late] }], ['ben', { calls: [said('I need help')] }])
    data.live = live(TOWN, { responders: many })
    const { user } = open('/incidents')
    expect(await screen.findAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent('Responder ben needs help.')
    await user.click(await button('1 more'))
    expect(ringing).toHaveBeenLastCalledWith([])
    expect(await screen.findByRole('dialog', { name: '2 people need help' })).toBeVisible()
    await user.click(await button('Call and answer Responder ana'))
    await user.click(await button('Not yet'))
    expect(await button('Call and answer Responder ben')).toBeVisible()
  })

  it('is not offered as a team to send, and has a place of their own in the list', async () => {
    data.live = live(TOWN, { responders: inNeed })
    open('/responders')
    const list = within(await screen.findByRole('region', { name: 'Needs help' }))
    expect(list.getByText('Responder ana')).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Ready to go' })).toBeNull()
    expect(canBeSent(inNeed[0]!)).toBe(false)
  })

  it('says so when they take it back', async () => {
    data.live = live(TOWN, { responders: inNeed })
    const { user } = open('/responders')
    await screen.findByText(/Responder ana needs help/)
    data.live = live(TOWN, { responders: people(['ana', { calls: [said('I am safe')] }]) })
    await user.click(await button('Call and answer'))
    expect(await screen.findByText(/Responder ana: “I am safe now.”/)).toBeVisible()
  })

  it('is over once somebody has reached them', () => {
    const settled = said('I need help', { settledAt: AT + 1 })
    data.live = live(TOWN, { responders: people(['ana', { calls: [settled] }]) })
    open('/responders')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
