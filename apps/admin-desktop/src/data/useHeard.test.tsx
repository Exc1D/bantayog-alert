import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { live, person, team, TOWN } from '../__tests__/office'
import { NoticeBar, NoticesProvider } from '../ui/Notices'
import { useHeard } from './useHeard'

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
let now: ReturnType<typeof live>
vi.mock('./LiveData', () => ({ useLive: () => now, within: () => [], DISPATCH_FIELDS: {} }))

function Page() {
  useHeard()
  return <NoticeBar />
}
const page = () => (
  <MemoryRouter>
    <NoticesProvider>
      <Page />
    </NoticesProvider>
  </MemoryRouter>
)
const ask = { id: 'a1', words: 'Can you see it?', at: 1, incidentId: 'i1' }
const answer = { text: 'Yes', at: 2, gotAt: 2, hasPhoto: false }

it('tells about an answer once, with the way to it, and not about old ones', () => {
  now = live(TOWN, { responders: [person('ana', { ask: { ...ask, id: 'old', answer } })] })
  const { rerender } = render(page())
  expect(screen.queryByRole('status')).toBeNull()

  now = live(TOWN, { responders: [person('ben', { ask: { ...ask, answer } })] })
  rerender(page())
  expect(screen.getByRole('status')).toHaveTextContent('Responder ben: “Can you see it?” Yes')
  expect(screen.getByRole('link', { name: 'Look' })).toHaveAttribute('href', '/incidents/i1#a1')
})

it('tells about a photo nobody asked for', () => {
  now = live(TOWN, { teams: [team()] })
  const { rerender } = render(page())
  now = live(TOWN, { teams: [team({ photos: [{ id: 'p1', incidentId: 'i1', at: 1 }] })] })
  rerender(page())
  expect(screen.getByRole('status')).toHaveTextContent('Responder ana sent a photo.')
})
