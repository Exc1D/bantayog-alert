import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const ONLY_FREE = [{ urls: ['stun:stun.cloudflare.com:3478'] }]
const RELAY = [{ urls: ['turn:turn.cloudflare.com:3478'], username: 'u', credential: 'c' }]
const fetchMock = vi.fn()
let iceServers: () => Promise<unknown>

beforeEach(async () => {
  vi.resetModules()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  ;({ iceServers } = await import('../ice-servers.js'))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
const withKey = () => {
  vi.stubEnv('TURN_KEY_ID', 'key')
  vi.stubEnv('TURN_KEY_API_TOKEN', 'token')
}

it('works without an account: then only phones that can reach each other', async () => {
  expect(await iceServers()).toEqual(ONLY_FREE)
  expect(fetchMock).not.toHaveBeenCalled()
})

it('gets a password for the relay that is good for a long job, and asks once an hour', async () => {
  withKey()
  vi.useFakeTimers()
  fetchMock.mockImplementation(() =>
    Promise.resolve(Response.json({ iceServers: RELAY }, { status: 201 })),
  )
  expect(await iceServers()).toEqual(RELAY)
  expect(await iceServers()).toEqual(RELAY)
  expect(fetchMock).toHaveBeenCalledOnce()
  const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit]
  expect(url).toBe(
    'https://rtc.live.cloudflare.com/v1/turn/keys/key/credentials/generate-ice-servers',
  )
  expect(options.headers).toMatchObject({ Authorization: 'Bearer token' })
  vi.advanceTimersByTime(61 * 60_000)
  await iceServers()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

it('still tries the direct way when the relay says no', async () => {
  withKey()
  fetchMock.mockResolvedValue(new Response('no', { status: 403 }))
  expect(await iceServers()).toEqual(ONLY_FREE)
  fetchMock.mockRejectedValue(new Error('down'))
  expect(await iceServers()).toEqual(ONLY_FREE)
})
