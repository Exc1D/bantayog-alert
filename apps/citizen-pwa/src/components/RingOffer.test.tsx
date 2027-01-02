import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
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

import { setHomeTown } from '../hooks/useHomeTown.js'
import { setLanguage } from '../hooks/useLanguage.js'
import { keepRinging, turnOffRinging } from '../lib/ringing.js'
import { RingAtHome } from './HomeTab/RingAtHome.js'
import { RingOffer } from './RingOffer.js'
import { RingSwitch } from './RingSwitch.js'

const phone = { permission: 'default', requestPermission: vi.fn<() => Promise<string>>() }
const press = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }))
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  setHomeTown(undefined)
  setLanguage('en')
  fake.uid = 'guest'
  fake.getToken.mockResolvedValue('phone-1')
  fake.deleteToken.mockResolvedValue(true)
  fake.sent.mockResolvedValue({ data: {} })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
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
  expect(fake.sent).toHaveBeenCalledWith('subscribeToAlerts', { token: 'phone-1', language: 'en' })
  view.unmount()
  const { container } = render(<RingOffer about="warnings" />)
  expect(container).toBeEmptyDOMElement()
})

it('says what the phone will ask, and never blames the signal for a missing yes', async () => {
  let answer: (said: string) => void = () => undefined
  phone.requestPermission.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        answer = resolve
      }),
  )
  render(<RingOffer about="warnings" />)
  expect(screen.getByText('Your phone will ask you. Tap Allow.')).toBeVisible()
  press('Yes, let it ring')
  expect(screen.getByRole('status')).toHaveTextContent('Tap Allow in the question')
  expect(screen.queryByRole('button')).toBeNull()
  answer('default')
  expect(await screen.findByRole('alert')).toHaveTextContent('Your phone still needs your yes.')
  press('Try again')
  expect(await screen.findByText('This phone will ring.')).toBeVisible()
})

it('lets them hear it, but not while a life is in danger', async () => {
  const showNotification = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { ready: Promise.resolve({ showNotification }) },
    configurable: true,
  })
  const view = await turnOn()
  press('Hear it now')
  await waitFor(() => {
    expect(showNotification).toHaveBeenCalledWith('This is how I call you', expect.anything())
  })
  view.unmount()
  localStorage.clear()
  render(<RingOffer about="report" isQuiet />)
  press('Yes, let it ring')
  expect(await screen.findByText('This phone will ring.')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Hear it now' })).toBeNull()
})

it('says so when they block it, and where that can be changed', async () => {
  phone.requestPermission.mockImplementation(() => {
    phone.permission = 'denied'
    return Promise.resolve('denied')
  })
  const offer = (
    <MemoryRouter>
      <RingOffer about="report" />
    </MemoryRouter>
  )
  const view = render(offer)
  press('Yes, let it ring')
  const line = await screen.findByText(/This phone will not ring/)
  await waitFor(() => {
    expect(line).toHaveFocus()
  })
  expect(screen.getByRole('link', { name: 'Open Settings' })).toHaveAttribute('href', '/settings')
  view.unmount()
  expect(render(offer).container).toBeEmptyDOMElement()
})

it('plays no try while a real alarm is on', async () => {
  render(<RingOffer about="warnings" isEmergency />)
  press('Yes, let it ring')
  expect(await screen.findByText('This phone will ring.')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Hear it now' })).toBeNull()
})

it('leaves them alone on Home for a month when they say not now', () => {
  const now = Date.now()
  const view = render(<RingAtHome now={now} />)
  press('Not now')
  expect(view.container).toBeEmptyDOMElement()
  view.unmount()
  const again = render(<RingAtHome now={now + 29 * 86_400_000} />)
  expect(again.container).toBeEmptyDOMElement()
  again.rerender(<RingAtHome now={now + 31 * 86_400_000} />)
  expect(screen.getByRole('button', { name: 'Yes, let it ring' })).toBeVisible()
})

it('can be switched in Settings, where the switch waits and the old error goes away', async () => {
  fake.sent.mockRejectedValueOnce(new Error('offline'))
  render(<RingSwitch />)
  const toggle = screen.getByRole('switch', { name: 'Let this phone ring' })
  fireEvent.click(toggle)
  expect(toggle).toBeDisabled()
  expect(await screen.findByRole('alert')).toHaveTextContent('This phone will not ring yet')
  fireEvent.click(toggle)
  expect(screen.queryByRole('alert')).toBeNull()
  await waitFor(() => {
    expect(toggle).toBeChecked()
  })
  fake.sent.mockRejectedValueOnce(new Error('offline'))
  fireEvent.click(toggle)
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not turn it off.')
  expect(toggle).toBeChecked()
  fireEvent.click(toggle)
  await waitFor(() => {
    expect(toggle).not.toBeChecked()
  })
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
  expect(screen.getByText('This phone will not ring for danger')).toBeVisible()
  expect(screen.getByText('The phone is set to block this app.')).toBeVisible()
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
  const stop = keepRinging()
  fake.signedIn?.()
  await waitFor(() => {
    expect(fake.getToken).toHaveBeenCalledTimes(2)
  })
  expect(fake.sent).not.toHaveBeenCalled()
  fake.getToken.mockResolvedValue('phone-2')
  fake.signedIn?.()
  await waitFor(() => {
    expect(fake.sent).toHaveBeenCalledWith('subscribeToAlerts', {
      token: 'phone-2',
      language: 'en',
    })
  })
  fake.uid = 'ana'
  fake.signedIn?.()
  await waitFor(() => {
    expect(fake.sent).toHaveBeenCalledTimes(2)
  })
  stop()
})

it('rings for the town they live in now, in the language they read now', async () => {
  const stop = keepRinging()
  setHomeTown('daet')
  expect(fake.sent).not.toHaveBeenCalled()
  const view = await turnOn()
  expect(fake.sent).toHaveBeenLastCalledWith('subscribeToAlerts', {
    ...{ token: 'phone-1', townId: 'daet', language: 'en' },
  })
  view.unmount()
  // The first one is lost on the way.
  fake.sent.mockRejectedValueOnce(new Error('offline'))
  setHomeTown('labo')
  await waitFor(() => {
    expect(fake.sent).toHaveBeenCalledTimes(2)
  })
  setLanguage('fil')
  await waitFor(() => {
    expect(fake.sent).toHaveBeenLastCalledWith('subscribeToAlerts', {
      ...{ token: 'phone-1', townId: 'labo', language: 'fil' },
    })
  })
  stop()
})

it('says for which town it rings', () => {
  const view = render(<RingOffer about="warnings" />)
  expect(screen.getByText(/warnings in Camarines Norte/)).toBeVisible()
  view.unmount()
  setHomeTown('daet')
  render(<RingOffer about="warnings" />)
  expect(screen.getByText(/warnings in Daet/)).toBeVisible()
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
