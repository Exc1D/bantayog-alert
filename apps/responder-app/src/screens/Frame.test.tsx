import '@testing-library/jest-dom/vitest'
import { expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const jobs = vi.hoisted(() => ({ running: undefined as object | undefined }))
vi.mock('../data/Jobs', () => ({ useRunningJob: () => jobs.running }))
vi.mock('../components/StatusBar', () => ({ StatusBar: () => null }))
vi.mock('../job/SosHold', () => ({ useSosHold: () => ({ isHeld: false }) }))

const { Frame } = await import('./Frame')
const show = () =>
  render(
    <MemoryRouter>
      <Frame>The page</Frame>
    </MemoryRouter>,
  )

it('has SOS on every page while they are on a job', () => {
  const { unmount } = show()
  expect(screen.queryByRole('button', { name: /^SOS/ })).toBeNull()
  unmount()
  jobs.running = { id: 'j1' }
  show()
  expect(screen.getByRole('button', { name: /^SOS/ })).toBeInTheDocument()
})
