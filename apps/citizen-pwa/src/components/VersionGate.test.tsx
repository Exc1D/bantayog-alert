import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface Listener {
  next: (snapshot: { exists: () => boolean; data: () => object }) => void
  error: (err: Error) => void
}
const server = vi.hoisted<{ listeners: Record<string, unknown> }>(() => ({ listeners: {} }))
vi.mock('../services/firebase.js', () => ({ hasFirebaseConfig: () => true, db: () => ({}) }))
vi.mock('firebase/firestore', () => ({
  doc: (_: unknown, __: string, id: string) => id,
  onSnapshot: (id: string, listener: unknown) => {
    server.listeners[id] = listener
    return () => undefined
  },
}))

import { VersionGate } from './VersionGate'

const minimum = () => server.listeners.min_app_version as Listener
const say = (data: object) => {
  act(() => {
    minimum().next({ exists: () => true, data: () => data })
  })
}

describe('the check whether this app is too old', () => {
  beforeEach(() => {
    vi.stubGlobal('__APP_VERSION__', '1.0.0')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(
      <VersionGate>
        <h1>Report an emergency</h1>
      </VersionGate>,
    )
  })

  it('never keeps anybody from reporting because the check itself failed', () => {
    act(() => {
      // The server is over its free limit for the day, for example.
      minimum().error(Object.assign(new Error('Quota exceeded.'), { code: 'resource-exhausted' }))
    })
    expect(screen.getByText('Report an emergency')).toBeVisible()
    for (const citizen of [7, 'newest', '2.0']) {
      say({ citizen })
      expect(screen.getByText('Report an emergency')).toBeVisible()
    }
  })

  it('gives an app that is too old a way to call for help', () => {
    say({ citizen: '2.0.0' })
    expect(screen.queryByText('Report an emergency')).toBeNull()
    expect(screen.getByRole('link', { name: /911/ })).toHaveAttribute('href', 'tel:911')
  })
})
