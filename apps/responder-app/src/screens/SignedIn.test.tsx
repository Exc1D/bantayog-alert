import { expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'

const loaded = vi.hoisted(() => vi.fn())
const { Plain } = vi.hoisted(() => ({
  Plain: ({ children }: { children?: ReactNode }) => children,
}))
vi.mock('../hooks/useTownHelp', () => ({ useTownHelp: loaded }))
vi.mock('../hooks/useTownNow', () => ({ useTownNow: () => 'daet' }))
vi.mock('../hooks/useResponderTelemetry', () => ({ useResponderTelemetry: vi.fn() }))
vi.mock('../camera/Camera', () => ({ CameraProvider: Plain }))
vi.mock('../components/PrivacyNoticeModal', () => ({ PrivacyNoticeModal: () => null }))
vi.mock('../services/push-client', () => ({ onAlertTap: () => vi.fn() }))
vi.mock('../data/Reach', () => ({ ReachProvider: Plain }))
vi.mock('../data/lock-screen-answer', () => ({ takeAnswer: vi.fn() }))
vi.mock('../data/Jobs', () => ({
  JobsProvider: Plain,
  useJobs: () => ({ open: [], sos: [], ready: true, tell: vi.fn() }),
}))
const { SignedIn } = await import('./SignedIn')

it('keeps where to bring people on the phone before anybody looks for it', () => {
  render(
    <MemoryRouter>
      <SignedIn uid="u">the app</SignedIn>
    </MemoryRouter>,
  )
  expect(loaded).toHaveBeenCalledWith('daet')
})
