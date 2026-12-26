import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { setHomeTown } from '../hooks/useHomeTown.js'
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

beforeEach(() => {
  vi.clearAllMocks()
  promptInstallSpy.mockResolvedValue(undefined)
  setHomeTown(undefined)
})

afterEach(() => {
  setLanguage('en')
})

describe('Onboarding', () => {
  it('says hello on one screen and asks which town to watch', async () => {
    await renderOnboarding()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent("Hi! I'm Bantay.")

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'labo' } })
    fireEvent.click(screen.getByRole('button', { name: "Let's go" }))
    expect(localStorage.getItem('bantayog_home_town')).toBe('labo')
    expect(setDoneSpy).toHaveBeenCalledWith(true)
    expect(navigateSpy).toHaveBeenCalledWith('/', { replace: true })
  })

  it('lets someone in without choosing a town', async () => {
    await renderOnboarding()
    fireEvent.click(screen.getByRole('button', { name: 'Choose a town later' }))
    expect(setDoneSpy).toHaveBeenCalledWith(true)
  })

  it('offers 911 and a report from the first second', async () => {
    await renderOnboarding()
    expect(screen.getByRole('link', { name: '911' })).toHaveAttribute('href', 'tel:911')
    expect(screen.getByRole('link', { name: 'Report now' })).toHaveAttribute('href', '/report')
  })

  it('offers to install the app, or not', async () => {
    await renderOnboarding()
    fireEvent.click(screen.getByRole('button', { name: /install/i }))
    expect(promptInstallSpy).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: /not now/i }))
    expect(dismissInstallPromptSpy).toHaveBeenCalledOnce()
  })

  it('switches to Filipino on the spot', async () => {
    await renderOnboarding()
    fireEvent.click(screen.getByRole('radio', { name: 'Filipino' }))
    expect(screen.getByRole('main')).toHaveAttribute('lang', 'fil')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Kumusta! Ako si Bantay.')
    expect(screen.getByRole('link', { name: 'Mag-ulat na' })).toBeInTheDocument()
  })
})
