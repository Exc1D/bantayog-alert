import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { TalkMessage } from '@bantayog/shared-validators'
import type { MyReport } from '../MapTab/types.js'

const {
  mockReports,
  mockTalk,
  mockWrite,
  mockFailed,
  mockRetry,
  mockHistory,
  mockError,
  mockCancelReport,
  mockDeleteReport,
} = vi.hoisted(() => ({
  mockCancelReport: vi.fn().mockResolvedValue(undefined),
  mockDeleteReport: vi.fn().mockResolvedValue(undefined),
  mockReports: { current: [] as MyReport[] },
  mockHistory: { current: [] as { status: string; at: number }[] },
  mockTalk: { current: { talk: [] as TalkMessage[], officeSeenAt: 0 } },
  mockWrite: vi.fn(),
  mockFailed: { current: false },
  mockRetry: vi.fn(),
  mockError: { current: null as string | null },
}))

vi.mock('../../hooks/useMyActiveReports.js', () => ({
  useMyActiveReports: () => ({
    reports: mockReports.current,
    loading: false,
    status: 'ready',
    error: mockError.current,
    retry: vi.fn(),
  }),
}))
vi.mock('../../hooks/useReportHistory.js', async () => {
  const { useState } = await import('react')
  return {
    useReportHistory: () => {
      const [mine, setMine] = useState<TalkMessage[]>([])
      const { talk, officeSeenAt } = mockTalk.current
      return {
        ...{ history: mockHistory.current, officeSeenAt, talk: [...talk, ...mine] },
        ...{ hasFailed: mockFailed.current, retry: mockRetry },
        add: (message: TalkMessage) => {
          setMine((before) => [...before, message])
        },
      }
    },
  }
})

vi.mock('../../services/callables.js', () => ({
  cancelReport: (id: string) => mockCancelReport(id) as unknown,
}))
vi.mock('firebase/functions', () => ({ httpsCallable: () => mockWrite }))
vi.mock('../../services/firebase.js', () => ({
  fns: () => ({}),
  hasFirebaseConfig: () => false,
}))
vi.mock('../../services/localForageReports.js', () => ({
  loadReports: () => Promise.resolve([{ publicRef: 'ABC123DE', secret: 's3cret' }]),
  deleteReport: (ref: string) => mockDeleteReport(ref) as unknown,
}))

import { ResponseThread } from './index.js'
import { setLanguage } from '../../hooks/useLanguage.js'

const flood: MyReport = {
  publicRef: 'ABC123DE',
  reportType: 'flood',
  severity: 'high',
  lat: 14.1,
  lng: 122.9,
  submittedAt: 1_713_350_000_000,
  status: 'assigned',
}

function renderThread() {
  return render(
    <MemoryRouter initialEntries={['/reports/ABC123DE']}>
      <Routes>
        <Route path="/reports/:id" element={<ResponseThread />} />
        <Route path="/profile" element={<p>Profile</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  localStorage.clear()
  mockFailed.current = false
  mockReports.current = [flood]
  mockHistory.current = []
  mockTalk.current = { talk: [], officeSeenAt: 0 }
  mockWrite.mockReset().mockResolvedValue({ data: { at: Date.now() } })
  mockError.current = null
})

describe('ResponseThread', () => {
  it('shows when the MDRRMO saw the report and when a responder was assigned', () => {
    mockHistory.current = [
      { status: 'awaiting_verify', at: flood.submittedAt + 120_000 },
      { status: 'assigned', at: flood.submittedAt + 360_000 },
    ]
    renderThread()

    expect(screen.getByRole('heading', { name: 'Seen by MDRRMO' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Responder assigned' })).toBeInTheDocument()
    const times = [...document.querySelectorAll('time')].map((el) => el.getAttribute('datetime'))
    expect(times).toContain(new Date(flood.submittedAt + 120_000).toISOString())
    expect(times).toContain(new Date(flood.submittedAt + 360_000).toISOString())
  })

  it('says without internet that the status is the last one it has', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    renderThread()
    expect(screen.getByRole('status')).toHaveTextContent(
      'No internet. This is the last update I have',
    )
    vi.restoreAllMocks()
  })

  it('tells a flood reporter what to do while help is coming, after the call-911 line', () => {
    renderThread()

    const guide = screen.getByRole('region', { name: /while you wait/i })
    expect(guide).toHaveTextContent(/highest floor/i)
    const call = screen.getByRole('link', { name: 'Call 911' })
    expect(call.compareDocumentPosition(guide)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('says what to do before how far it is, when a life is in danger', () => {
    const order = () => {
      const [guide, progress] = [
        screen.getByRole('region', { name: /while you wait/i }),
        screen.getByRole('heading', { name: 'Where it is now' }),
      ]
      return guide.compareDocumentPosition(progress)
    }
    const view = renderThread()
    expect(order()).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    view.unmount()
    mockReports.current = [{ ...flood, severity: 'medium' }]
    renderThread()
    expect(order()).toBe(Node.DOCUMENT_POSITION_PRECEDING)
  })

  it('keeps the advice when the report was merged into another one, which is still open', () => {
    mockReports.current = [{ ...flood, status: 'merged_as_duplicate' }]
    renderThread()

    expect(screen.getByRole('region', { name: /while you wait/i })).toBeInTheDocument()
  })

  it('drops the advice once the reporter withdrew the report', () => {
    mockReports.current = [{ ...flood, status: 'cancelled' }]
    renderThread()

    expect(screen.queryByRole('region', { name: /while you wait/i })).not.toBeInTheDocument()
  })

  it('drops the waiting advice once the report is resolved', () => {
    mockReports.current = [{ ...flood, status: 'resolved' }]
    renderThread()

    expect(screen.queryByRole('region', { name: /while you wait/i })).not.toBeInTheDocument()
  })
})

describe('Withdrawing a report', () => {
  const withdrawable: MyReport = { ...flood, id: 'report-1', status: 'awaiting_verify' }

  it('withdraws it after asking, then goes back to Profile', async () => {
    mockReports.current = [withdrawable]
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }))
    expect(mockCancelReport).not.toHaveBeenCalled()
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Withdraw report' }),
    )
    expect(await screen.findByText('Profile')).toBeInTheDocument()
    expect(mockCancelReport).toHaveBeenCalledWith('report-1')
    expect(mockDeleteReport).toHaveBeenCalledWith('ABC123DE')
  })

  it.each([
    ['responders have taken it up', { ...withdrawable, status: 'assigned' as const }],
    ['the server has not told us its id', { ...flood, status: 'new' as const }],
  ])('is not offered once %s', (_, report) => {
    mockReports.current = [report]
    renderThread()
    expect(screen.queryByRole('button', { name: 'Withdraw report' })).not.toBeInTheDocument()
  })
})

describe('ResponseThread in Filipino', () => {
  beforeEach(() => {
    setLanguage('fil')
  })

  afterEach(() => {
    setLanguage('en')
  })

  it('tells the reporter where help stands, and what to do meanwhile, in Filipino', () => {
    mockHistory.current = [{ status: 'awaiting_verify', at: flood.submittedAt + 120_000 }]
    renderThread()

    expect(screen.getByText(/Ulat ng Baha/)).toHaveTextContent('ABC123DE')
    expect(
      screen.getByRole('heading', { level: 1, name: 'May naitalagang responder' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Nakita na ng MDRRMO' })).toBeInTheDocument()

    const guide = screen.getByRole('region', { name: 'Habang naghihintay' })
    expect(guide).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tumawag sa 911' })).toBeInTheDocument()
    expect(document.querySelector('main[lang="fil"]')).not.toBeNull()
  })

  it('says a missing report is not found, in Filipino', () => {
    mockReports.current = []
    renderThread()

    expect(screen.getByRole('heading', { name: 'Hindi ko makita ang ulat' })).toBeInTheDocument()
  })

  it('says reports could not load, in Filipino', () => {
    mockReports.current = []
    mockError.current = "We can't load your reports right now"
    renderThread()

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Hindi makuha ang iyong mga ulat ngayon',
    )
  })
})

describe('the office and the person who reported', () => {
  const heard = { ...flood, lastStatusAt: flood.submittedAt + 1000 }
  const office = (more: Partial<TalkMessage>): TalkMessage => ({
    ...{ id: 'q1', from: 'office', at: flood.submittedAt + 2000, kind: 'yes_no' },
    ...{ words: 'Is anybody hurt?', ready: 'hurt' },
    ...more,
  })
  const tap = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }))
  }
  const written = () => mockWrite.mock.calls.map(([sent]) => sent as Record<string, unknown>)

  it('answers in Filipino with one tap, and the office gets English', async () => {
    setLanguage('fil')
    mockReports.current = [heard]
    mockTalk.current = { talk: [office({})], officeSeenAt: 0 }
    renderThread()
    expect(screen.getByText('May nasaktan ba?')).toBeVisible()
    tap('Oo')
    // The question is answered: its buttons go, and the answer stays in their own words.
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Oo' })).toBeNull()
    })
    expect(screen.getByText('Oo')).toBeVisible()
    expect(written()).toEqual([
      expect.objectContaining({
        publicRef: 'ABC123DE',
        secret: 's3cret',
        words: 'Yes',
        answers: 'q1',
      }),
    ])
    setLanguage('en')
  })

  it('never sends "No" to one question again as the answer to another', async () => {
    mockReports.current = [heard]
    mockTalk.current = { talk: [office({ ready: 'safe' })], officeSeenAt: 0 }
    mockWrite.mockRejectedValueOnce(new Error('offline'))
    const view = renderThread()
    tap('No')
    await waitFor(() => {
      expect(written()).toHaveLength(1)
    })
    view.unmount()
    const newer = office({ id: 'q2', ready: 'needed', toAll: true, at: flood.submittedAt + 3000 })
    mockTalk.current = { talk: [office({ ready: 'safe' }), newer], officeSeenAt: 0 }
    renderThread()
    tap('No')
    await waitFor(() => {
      expect(written().map(({ answers }) => answers)).toEqual(['q1', 'q2'])
    })
    expect(new Set(written().map(({ id }) => id)).size).toBe(2)
  })

  it('keeps the words when they were not sent, and sends them once', async () => {
    mockReports.current = [heard]
    mockWrite.mockRejectedValueOnce(new Error('offline'))
    renderThread()
    tap('Tell the office something')
    const box = screen.getByLabelText('Tell the office something')
    fireEvent.change(box, { target: { value: 'The water is rising' } })
    tap('Send')
    expect(await screen.findByRole('alert')).toHaveTextContent('It was not sent')
    expect(box).toHaveValue('The water is rising')
    tap('Send')
    await screen.findByRole('button', { name: 'Tell the office something' })
    const [first, second] = written().map(({ id }) => id)
    expect(first).toMatch(/^[0-9a-f-]{36}$/)
    expect(second).toBe(first)
  })

  it('asks if it is solved once the office says it is over', async () => {
    mockReports.current = [{ ...heard, status: 'resolved' }]
    renderThread()
    tap('No, not yet')
    expect(await screen.findByText(/Sent: it is not solved yet. What is still wrong/)).toBeVisible()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('You said it is not solved')
    expect(written()).toEqual([expect.objectContaining({ isSolved: false })])
    // The question stays in the story, without its buttons.
    expect(screen.getByText('Is the problem solved?')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'No, not yet' })).toBeNull()
  })

  it('thanks them only once they say that it is solved', async () => {
    mockReports.current = [{ ...heard, status: 'resolved' }]
    renderThread()
    const title = screen.getByRole('heading', { level: 1 })
    expect(title).toHaveTextContent('The office says it is finished')
    expect(screen.queryByText(/You helped your town/)).toBeNull()
    tap('Yes, it is solved')
    expect(await screen.findByText(/You helped your town/)).toBeVisible()
  })

  it('offers to try again when the words of the office did not come', () => {
    mockReports.current = [{ ...heard, officeWroteAt: heard.submittedAt + 5000 }]
    const view = renderThread()
    expect(screen.getByText(/Getting the message/)).toBeVisible()
    view.unmount()
    mockFailed.current = true
    renderThread()
    expect(screen.getByText(/it did not load/)).toBeVisible()
    tap('Try again')
    expect(mockRetry).toHaveBeenCalled()
    expect(localStorage.getItem('bantayog_responder_notice_seen')).toBeNull()
  })

  it('never leaves a counted answer waiting to be read', () => {
    mockReports.current = [{ ...heard, officeWroteAt: heard.submittedAt + 2000 }]
    const asked = office({ ready: 'needed', toAll: true })
    const answer = { id: 'no', from: 'citizen', words: 'No', kind: 'words', answers: asked.id }
    const no = { ...answer, at: asked.at + 1 }
    mockTalk.current = { talk: [asked, no as TalkMessage], officeSeenAt: 0 }
    renderThread()
    expect(screen.getByText('The office has your answer')).toBeVisible()
    expect(screen.queryByText('Sent. Not read yet.')).toBeNull()
  })

  it('shows 911 to somebody who is not safe, and moves the keyboard to the story', async () => {
    mockReports.current = [{ ...heard, officeWroteAt: heard.submittedAt + 2000 }]
    mockTalk.current = { talk: [office({ ready: 'safe' })], officeSeenAt: 0 }
    renderThread()
    tap('No')
    expect(await screen.findByText('Call 911 now if you can.')).toBeVisible()
    expect(screen.getByText('Sent. Not read yet.')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'You and the office' })).toHaveFocus()
  })

  it('keeps an unsent draft, and says when the box is full', () => {
    mockReports.current = [heard]
    const view = renderThread()
    tap('Tell the office something')
    const box = screen.getByLabelText('Tell the office something')
    expect(box).toHaveFocus()
    fireEvent.change(box, { target: { value: 'a'.repeat(250) } })
    expect(screen.getByText('50 letters left')).toBeVisible()
    fireEvent.change(box, { target: { value: 'a'.repeat(300) } })
    expect(screen.getByText(/^Full/)).toBeVisible()
    view.unmount()
    renderThread()
    expect(screen.getByLabelText('Tell the office something')).toHaveValue('a'.repeat(300))
    tap('Cancel')
    expect(screen.getByRole('button', { name: 'Tell the office something' })).toBeVisible()
  })

  it('shows the last messages first, and stops after ten that nobody read', () => {
    mockReports.current = [heard]
    const mine = Array.from({ length: 10 }, (_, i) => ({
      ...{ id: String(i), from: 'citizen' as const, words: `Message ${String(i)}` },
      ...{ at: heard.submittedAt + i, kind: 'words' as const },
    }))
    mockTalk.current = { talk: mine, officeSeenAt: 0 }
    renderThread()
    expect(screen.getByText(/You sent 10 messages/)).toBeVisible()
    expect(screen.queryByText('Message 0')).toBeNull()
    tap('Show 7 earlier messages')
    expect(screen.getByText('Message 0')).toBeVisible()
    expect(screen.getAllByRole('link', { name: 'Call 911' })).toHaveLength(1)
  })

  it('does not ask what is still wrong when they cannot write it, and shows 911 in its place', () => {
    const closed = { ...heard, status: 'closed' as const, lastStatusAt: heard.submittedAt }
    mockReports.current = [closed]
    const no = { words: 'No, not yet', isSolved: false }
    const mine = Array.from({ length: 10 }, (_, i) => ({
      ...{ id: String(i), from: 'citizen' as const, words: `Message ${String(i)}` },
      ...{ at: heard.submittedAt + i, kind: 'words' as const },
      ...(i === 9 && no),
    }))
    mockTalk.current = { talk: mine, officeSeenAt: 0 }
    renderThread()
    expect(screen.getByText(/You sent 10 messages/)).toBeVisible()
    expect(screen.queryByText(/What is still wrong/)).toBeNull()
    expect(screen.getByRole('link', { name: 'Call 911' })).toBeVisible()
  })

  it('says when the office has read it', () => {
    mockReports.current = [heard]
    const mine = { id: 'm', from: 'citizen', words: 'Hello', at: heard.submittedAt, kind: 'words' }
    mockTalk.current = { talk: [mine as TalkMessage], officeSeenAt: heard.submittedAt + 1 }
    renderThread()
    expect(screen.getByText('The office has read this')).toBeVisible()
  })

  it('cannot write about a report that was taken back', () => {
    mockReports.current = [{ ...heard, status: 'cancelled' }]
    renderThread()
    expect(screen.queryByRole('button', { name: 'Tell the office something' })).toBeNull()
  })
})
