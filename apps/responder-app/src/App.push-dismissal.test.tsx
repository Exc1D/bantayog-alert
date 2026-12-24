import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const mockRegister = vi.hoisted(() => vi.fn())
const mockUser = vi.hoisted(() => ({ uid: 'responder-1' }))

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false },
}))

vi.mock('@bantayog/shared-ui', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({ user: mockUser }),
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

vi.mock('./hooks/useRegisterFcmToken', () => ({
  useRegisterFcmToken: () => ({ register: mockRegister }),
}))

vi.mock('./app/firebase', () => ({ auth: {} }))
vi.mock('./routes', () => ({ AppRouter: () => null }))
vi.mock('./hooks/useOwnDispatches', () => ({
  useOwnDispatches: () => ({ groups: { active: [], pending: [] } }),
}))
vi.mock('./hooks/useResponderTelemetry', () => ({ useResponderTelemetry: () => null }))
vi.mock('./components/VersionGate', () => ({
  VersionGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('./components/PrivacyNoticeModal', () => ({ PrivacyNoticeModal: () => null }))

import { FcmSetup } from './App'

const dismissalKey = 'bantayog.responder.push-warning-dismissed:responder-1'

const cannotReceiveAlerts = 'This phone cannot receive dispatch alerts'

function allowNotificationsWithWorker() {
  for (const field of [
    'API_KEY',
    'AUTH_DOMAIN',
    'PROJECT_ID',
    'STORAGE_BUCKET',
    'MESSAGING_SENDER_ID',
    'APP_ID',
  ]) {
    vi.stubEnv(`VITE_FIREBASE_${field}`, 'test')
  }
  const registerWorker = vi.fn().mockResolvedValue({ active: { postMessage: vi.fn() } })
  Object.defineProperty(globalThis, 'Notification', {
    value: { permission: 'granted' },
    configurable: true,
  })
  Object.defineProperty(globalThis, 'navigator', {
    value: { serviceWorker: { register: registerWorker } },
    configurable: true,
  })
  return registerWorker
}

describe('FcmSetup push warning dismissal', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    globalThis.localStorage.clear()
    globalThis.history.replaceState({}, '', '/')
    Object.defineProperty(globalThis, 'Notification', {
      value: { permission: 'denied' },
      writable: true,
      configurable: true,
    })
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      writable: true,
      configurable: true,
    })
  })

  it('persists dismissal and does not show the warning again after remount', async () => {
    const user = userEvent.setup()
    const firstRender = render(<FcmSetup />)

    expect(screen.getByText('Dispatch push notifications are blocked')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /dismiss/i }))

    expect(globalThis.localStorage.getItem(dismissalKey)).toBe('denied')
    expect(screen.queryByText('Dispatch push notifications are blocked')).not.toBeInTheDocument()

    firstRender.unmount()
    render(<FcmSetup />)

    expect(screen.queryByText('Dispatch push notifications are blocked')).not.toBeInTheDocument()
  })

  it('warns every time the app opens while this phone cannot register for alerts', async () => {
    const user = userEvent.setup()
    allowNotificationsWithWorker()
    mockRegister.mockResolvedValue({ token: null, error: 'vapid_key_missing' })
    const firstRender = render(<FcmSetup />)

    expect(await screen.findByText(cannotReceiveAlerts)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /dismiss/i }))
    expect(screen.queryByText(cannotReceiveAlerts)).not.toBeInTheDocument()

    firstRender.unmount()
    render(<FcmSetup />)
    expect(await screen.findByText(cannotReceiveAlerts)).toBeInTheDocument()
  })

  it('runs the whole setup again on retry and clears the warning once registered', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const registerWorker = allowNotificationsWithWorker()
    registerWorker.mockRejectedValueOnce(new Error('offline'))
    mockRegister.mockResolvedValue({ token: 'phone-token' })
    render(<FcmSetup />)

    await user.click(await screen.findByRole('button', { name: /try again/i }))

    await waitFor(() => {
      expect(screen.queryByText(cannotReceiveAlerts)).not.toBeInTheDocument()
    })
    expect(registerWorker).toHaveBeenCalledTimes(2)
    expect(mockRegister).toHaveBeenCalledTimes(1)
  })

  it('warns when the browser has no push support at all', async () => {
    Reflect.deleteProperty(globalThis, 'Notification')
    render(<FcmSetup />)
    expect(await screen.findByText(cannotReceiveAlerts)).toBeInTheDocument()
  })

  it('does not show the push warning during TOTP enrollment', () => {
    globalThis.history.replaceState({}, '', '/totp-enroll')

    render(<FcmSetup />)

    expect(screen.queryByText('Dispatch push notifications are blocked')).not.toBeInTheDocument()
  })
})
