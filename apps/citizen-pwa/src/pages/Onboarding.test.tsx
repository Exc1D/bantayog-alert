import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { setLanguage } from '../hooks/useLanguage.js'

const navigateSpy = vi.hoisted(() => vi.fn())
vi.mock('react-router-dom', async (importActual) => {
  const actual = await importActual<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => navigateSpy }
})

const setDoneSpy = vi.hoisted(() => vi.fn())
vi.mock('../lib/store.js', () => ({
  useUIStore: (
    sel: (s: {
      hasCompletedOnboarding: boolean
      setHasCompletedOnboarding: typeof setDoneSpy
    }) => unknown,
  ) => sel({ hasCompletedOnboarding: false, setHasCompletedOnboarding: setDoneSpy }),
}))

const promptInstallSpy = vi.hoisted(() => vi.fn())
const dismissInstallPromptSpy = vi.hoisted(() => vi.fn())
vi.mock('../hooks/useInstallPrompt.js', () => ({
  useInstallPrompt: () => ({
    canInstall: true,
    platform: 'chromium',
    promptInstall: promptInstallSpy,
    dismissInstallPrompt: dismissInstallPromptSpy,
    isInstalled: false,
  }),
}))

async function renderOnboarding() {
  const { Onboarding } = await import('./Onboarding.js')
  return render(
    <MemoryRouter>
      <Onboarding />
    </MemoryRouter>,
  )
}

describe('Onboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    promptInstallSpy.mockResolvedValue(undefined)
  })

  it('renders step 0 — Welcome', async () => {
    await renderOnboarding()
    expect(screen.getByText(/welcome to bantayog/i)).toBeInTheDocument()
  })

  it('gives each step a main landmark, one h1 and a full-size Skip', async () => {
    await renderOnboarding()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/welcome to bantayog/i)
    expect(screen.getByRole('button', { name: 'Skip' })).toHaveClass('min-h-11')
  })

  it('completes onboarding and navigates to /', async () => {
    await renderOnboarding()
    // Step 0 → 1
    fireEvent.click(screen.getByRole('button', { name: /get started/i }))
    expect(screen.getByText(/three steps/i)).toBeInTheDocument()
    // Step 1 → done
    fireEvent.click(screen.getByRole('button', { name: /start reporting/i }))
    expect(setDoneSpy).toHaveBeenCalledWith(true)
    expect(navigateSpy).toHaveBeenCalledWith('/', { replace: true })
  })

  it('renders install prompt panel on step 1 and buttons call handlers', async () => {
    await renderOnboarding()

    // Advance to step 1
    fireEvent.click(screen.getByRole('button', { name: /get started/i }))

    // Install panel should be visible
    expect(screen.getByText(/install bantayog for faster access/i)).toBeInTheDocument()

    // Click Install button
    fireEvent.click(screen.getByRole('button', { name: /install/i }))
    expect(promptInstallSpy).toHaveBeenCalledOnce()

    // Click Not now button
    fireEvent.click(screen.getByRole('button', { name: /not now/i }))
    expect(dismissInstallPromptSpy).toHaveBeenCalledOnce()
  })
})

describe('Onboarding language choice', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    setLanguage('en')
  })

  it('lets a new citizen pick Filipino on the first screen', async () => {
    setLanguage('en')
    await renderOnboarding()

    fireEvent.click(screen.getByRole('radio', { name: 'Filipino' }))

    expect(screen.getByRole('main')).toHaveAttribute('lang', 'fil')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Maligayang pagdating sa Bantayog',
    )
    expect(screen.getByRole('button', { name: 'Laktawan' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Magsimula' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Tatlong hakbang para tumulong sa komunidad',
    )
    expect(screen.getByRole('button', { name: 'I-install ang Bantayog app' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Simulan ang Pag-uulat' })).toBeInTheDocument()
  })
})
