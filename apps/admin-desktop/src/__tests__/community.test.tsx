import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { live, open, PROVINCE, TOWN } from './office'

const data = vi.hoisted<{ live: unknown; lists: Record<string, [string, object][]> }>(() => ({
  live: {},
  lists: {},
}))
const call = vi.hoisted(() => vi.fn<(name: string, payload: unknown) => Promise<unknown>>())

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('firebase/functions', () => ({
  httpsCallable: (_: unknown, name: string) => (payload: unknown) =>
    call(name, payload).then((result) => ({ data: result })),
}))
vi.mock('firebase/firestore', async (actual) => ({
  ...(await actual<typeof import('firebase/firestore')>()),
  ...{ collection: vi.fn(), query: vi.fn(), where: vi.fn(), or: vi.fn(), doc: vi.fn() },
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
vi.mock('../data/useLiveQuery', () => ({
  useLiveQuery: (key: string | null, _: unknown, to: (id: string, doc: object) => unknown) => ({
    items: (data.lists[key?.split(':daet')[0] ?? ''] ?? []).map(([id, doc]) => to(id, doc)),
    ready: true,
    failed: false,
  }),
}))
vi.mock('../screens/incidents/IncidentMap', () => ({ default: () => null }))
vi.mock('../screens/incidents/PlaceMap', () => ({ default: () => null }))

const button = (name: string | RegExp) => screen.findByRole('button', { name })
const dialog = async () => within(await screen.findByRole('dialog'))
const sent = (name: string) => call.mock.calls.filter(([one]) => one === name).map(([, x]) => x)
const post = (change: object = {}) => ({
  ...{ municipalityId: 'daet', municipalityLabel: 'Daet', authorUid: 'rosa' },
  ...{ body: 'The bridge fell!', visibility: 'public', createdAt: Date.now(), ...change },
})
const untrue = { isTrue: false, office: 'Daet MDRRMO', at: 5 }
const posts = () => open('/public?show=posts')

beforeEach(() => {
  call.mockReset().mockResolvedValue({})
  data.live = live(TOWN, {})
  data.lists = {}
})

describe('the community feed in the office', () => {
  it('writes to the own town', async () => {
    const { user } = posts()
    await user.click(await button('Write in the feed'))
    const box = await dialog()
    await user.type(box.getByLabelText(/What do people have to know/), 'Relief goods at 2 PM')
    await user.click(box.getByRole('button', { name: 'Post it' }))
    await waitFor(() => {
      expect(sent('postAsOffice')).toMatchObject([
        { where: 'daet', words: 'Relief goods at 2 PM', isPinned: false },
      ])
    })
  })

  it('writes to every town from the province', async () => {
    data.live = live(PROVINCE, {})
    const { user } = posts()
    await user.click(await button('Write in the feed'))
    const box = await dialog()
    await user.type(box.getByLabelText(/What do people have to know/), 'No classes tomorrow')
    await user.click(box.getByLabelText('Keep it at the top until we take it down'))
    await user.click(box.getByRole('button', { name: 'Post it' }))
    await waitFor(() => {
      expect(sent('postAsOffice')).toMatchObject([{ where: 'province', isPinned: true }])
    })
  })

  it('says what is true under a rumour, and needs the true words', async () => {
    data.lists = { 'posts:recent': [['p1', post()]] }
    const { user } = posts()
    await user.click(await button('Say if it is true'))
    const box = await dialog()
    await user.click(box.getByLabelText('It is not true'))
    expect(box.getByRole('button', { name: 'Say it' })).toBeDisabled()
    await user.type(box.getByLabelText(/What is true/), 'The bridge is open.')
    await user.click(box.getByRole('button', { name: 'Say it' }))
    await waitFor(() => {
      expect(sent('judgePost')).toMatchObject([
        {
          postId: 'p1',
          change: { kind: 'verdict', isTrue: false, words: 'The bridge is open.' },
        },
      ])
    })
  })

  it('puts what citizens flagged first, with a mark on the tab, until somebody looked', async () => {
    const flags = { isFlagged: true, reportedCount: 3, flags: { unrelated: 2, private: 1 } }
    const flagged = [['p2', post({ ...flags, body: 'Selling rice' })]]
    data.lists = {
      'posts:recent': [['p1', post()]],
      'posts:flagged': flagged as [string, object][],
    }
    const { user } = posts()
    const part = within(await screen.findByRole('region', { name: 'Citizens flagged these' }))
    expect(part.getByText('Selling rice')).toBeVisible()
    expect(
      part.getByText('3 citizens flagged this: shows a name, number or home, not about safety (2)'),
    ).toBeVisible()
    expect(screen.getAllByText('posts flagged by citizens').length).toBeGreaterThan(0)
    await user.click(part.getByRole('button', { name: 'It can stay' }))
    await waitFor(() => {
      expect(sent('judgePost')).toMatchObject([{ postId: 'p2', change: { kind: 'keep' } }])
    })
  })

  it('puts the most harmful post first, and says why the person is stopped', async () => {
    const at = { isFlagged: true, reportedCount: 2 }
    data.lists = {
      'posts:flagged': [
        ['p1', post({ ...at, body: 'Selling a phone', flags: { unrelated: 2 } })],
        ['p2', post({ ...at, body: 'His number', flags: { untrue: 1, private: 2 } })],
      ],
    }
    const { user } = posts()
    const part = within(await screen.findByRole('region', { name: 'Citizens flagged these' }))
    const [first] = part.getAllByRole('listitem')
    expect(first).toHaveTextContent('His number')
    await user.click(part.getAllByRole('button', { name: 'Stop this person' })[0] ?? document.body)
    expect(screen.getByLabelText(/name, number or home/)).toBeChecked()
  })

  it('stops a person for a week and hides what they wrote', async () => {
    data.lists = {
      'posts:recent': [
        ['p1', post()],
        ['p2', post({ body: 'Run!' })],
        ['p3', post({ body: 'Water is low here', authorUid: 'ben' })],
        ['p4', post({ body: 'The dam broke', verdict: { ...untrue, words: 'It did not' } })],
      ],
    }
    const { user } = posts()
    await user.click((await screen.findAllByRole('button', { name: 'Stop this person' }))[0]!)
    const box = await dialog()
    expect(box.getByText(/can still send reports/)).toBeVisible()
    // The correction stays for everybody who read the rumour.
    expect(box.getByText(/^1 post that you called not true/)).toBeVisible()
    await user.click(box.getByLabelText('What they post is not true'))
    await user.selectOptions(box.getByLabelText('For how long?'), '7')
    await user.click(box.getByRole('button', { name: 'Stop them' }))
    await waitFor(() => {
      expect(sent('setCitizenContentVisibility')).toHaveLength(2)
    })
    expect(sent('stopPosting')).toMatchObject([{ stop: { why: 'untrue', days: 7 } }])
  })

  it('lets a stopped person post again', async () => {
    const stop = { kind: 'posting_stop', uid: 'rosa', municipalityId: 'daet', postId: 'p1' }
    data.lists = {
      'posting-stops': [
        ['s1', { ...stop, office: 'Daet MDRRMO', why: 'untrue', until: null, lastWords: 'Fell' }],
        ['s2', { ...stop, office: 'Daet MDRRMO', why: 'untrue', until: 5, lastWords: 'Over' }],
      ],
    }
    const { user } = posts()
    await user.click(await button('Let them post again: Fell'))
    expect(screen.queryByText(/Over/)).toBeNull()
    await waitFor(() => {
      expect(sent('stopPosting')).toMatchObject([{ postId: 'p1', stop: null, where: 'daet' }])
    })
  })

  it('shows a town who the province stopped, and leaves that to the province', async () => {
    const stop = { kind: 'posting_stop', uid: 'rosa', municipalityId: 'province', postId: 'p1' }
    const more = { office: 'Camarines Norte PDRRMO', why: 'untrue', until: null, lastWords: 'Fell' }
    data.lists = {
      'posts:recent': [['p1', post()]],
      'posting-stops': [['s1', { ...stop, ...more }]],
    }
    posts()
    expect(await screen.findByText('This person may not post now')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Stop this person' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Let them post again/ })).toBeNull()
  })

  it('can keep a post of an office that citizens flagged', async () => {
    const official = { office: 'Daet MDRRMO', isFlagged: true, reportedCount: 1 }
    data.lists = { 'posts:flagged': [['p1', post(official)]] }
    const { user } = posts()
    await user.click(await button('It can stay'))
    await waitFor(() => {
      expect(sent('judgePost')).toMatchObject([{ postId: 'p1', change: { kind: 'keep' } }])
    })
  })

  it('leaves a post of the province to the province', async () => {
    const official = { office: 'Camarines Norte PDRRMO', municipalityId: 'province' }
    data.lists = { 'posts:recent': [['p1', post({ ...official, body: 'No classes' })]] }
    posts()
    expect(await screen.findByText('Only the province can change this.')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Hide from citizens/ })).toBeNull()
  })
})
