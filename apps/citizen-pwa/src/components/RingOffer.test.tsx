import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const fake = vi.hoisted(() => ({
  uid: 'guest',
  sent: vi.fn(),
  getToken: vi.fn(),
  deleteToken: vi.fn(),
  signedIn: undefined as (() => void) | undefined,
}))
vi.mock('firebase/messaging', () => ({
  getMessaging: () => ({}),
  getToken: fake.getToken,
  deleteToken: fake.deleteToken,
}))
vi.mock('../services/firebase.js', () => ({
  hasFirebaseConfig: () => true,
  fns: () => ({}),
  ensureSignedIn: () => Promise.resolve(fake.uid),
  auth: () => ({
    onAuthStateChanged: (listener: () => void) => {
      fake.signedIn = listener
      return () => undefined
    },
  }),
  httpsCallable: (_: unknown, name: string) => (data: unknown) =>
    fake.sent(name, data) as Promise<unknown>,
}))

import { keepRinging, turnOffRinging } from '../lib/ringing.js'
import { RingOffer } from './RingOffer.js'

const phone = { permission: 'default', requestPermission: vi.fn<() => Promise<string>>() }
const press = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }))
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  fake.uid = 'guest'
  fake.getToken.mockResolvedValue('phone-1')
  fake.deleteToken.mockResolvedValue(true)
  fake.sent.mockResolvedValue({ data: {} })
  phone.permission = 'default'
  phone.requestPermission.mockImplementation(() => {
    phone.permission = 'granted'
    return Promise.resolve('granted')
  })
  vi.stubGlobal('Notification', phone)
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { ready: Promise.resolve({}) },
    configurable: true,
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'serviceWorker')
})

const turnOn = async () => {
  const view = render(<RingOffer about="report" />)
  press('Yes, let it ring')
  expect(await screen.findByText('This phone will ring.')).toBeVisible()
  return view
}

it('makes the phone of somebody without an account ring, and then asks no more', async () => {
  const view = await turnOn()
  expect(fake.sent).toHaveBeenCalledWith('subscribeToAlerts', { token: 'phone-1' })
  view.unmount()
  const { container } = render(<RingOffer about="warnings" />)
  expect(container).toBeEmptyDOMElement()
})

it('never says that it will ring when the server did not hear it', async () => {
  fake.sent.mockRejectedValueOnce(new Error('offline'))
  render(<RingOffer about="report" />)
  press('Yes, let it ring')
  expect(await screen.findByRole('alert')).toHaveTextContent('This phone will not ring yet')
  press('Try again')
  expect(await screen.findByText('This phone will ring.')).toBeVisible()
})

it('shows how to undo it when the phone blocks it', () => {
  phone.permission = 'denied'
  render(<RingOffer about="warnings" />)
  expect(screen.getByText('Your phone is blocking them.')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Yes, let it ring' })).toBeNull()
})

it('tells an iPhone to put the app on the Home Screen, but not right after a report', () => {
  vi.unstubAllGlobals()
  const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone')
  const { container, rerender } = render(<RingOffer about="report" />)
  expect(container).toBeEmptyDOMElement()
  rerender(<RingOffer about="warnings" />)
  expect(screen.getByText(/must be on your Home Screen first/)).toBeVisible()
  agent.mockRestore()
})

it('keeps ringing when the address of the phone or the person changes', async () => {
  await turnOn()
  fake.sent.mockClear()
  keepRinging()
  fake.signedIn?.()
  await waitFor(() => {
    expect(fake.getToken).toHaveBeenCalledTimes(2)
  })
  expect(fake.sent).not.toHaveBeenCalled()
  fake.getToken.mockResolvedValue('phone-2')
  fake.signedIn?.()
  await waitFor(() => {
    expect(fake.sent).toHaveBeenCalledWith('subscribeToAlerts', { token: 'phone-2' })
  })
  fake.uid = 'ana'
  fake.signedIn?.()
  await waitFor(() => {
    expect(fake.sent).toHaveBeenCalledTimes(2)
  })
})

it('stays on when the server could not be told to stop', async () => {
  await turnOn()
  fake.sent.mockRejectedValueOnce(new Error('offline'))
  await expect(turnOffRinging()).rejects.toThrow('offline')
  expect(fake.deleteToken).not.toHaveBeenCalled()
  await turnOffRinging()
  expect(fake.deleteToken).toHaveBeenCalledOnce()
  expect(localStorage.getItem('bantayog_ring')).toBeNull()
})

it('can be turned off when it rings for somebody who has left this phone', async () => {
  await turnOn()
  fake.sent.mockRejectedValueOnce({ code: 'functions/permission-denied' })
  await turnOffRinging()
  expect(localStorage.getItem('bantayog_ring')).toBeNull()
})
