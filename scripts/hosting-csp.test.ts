import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

interface HostingTarget {
  target: string
  headers: { source: string; headers: { key: string; value: string }[] }[]
}

const config = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../firebase.json'), 'utf8'),
) as { hosting: HostingTarget[] }

function sources(hosting: HostingTarget, kind: 'connect-src' | 'media-src'): string[] {
  const csp = hosting.headers
    .flatMap((rule) => rule.headers)
    .find((header) => header.key === 'Content-Security-Policy')?.value
  const directive = csp?.split(';').find((part) => part.trim().startsWith(`${kind} `))
  return directive?.trim().split(' ').slice(1) ?? []
}

describe('hosting Content-Security-Policy', () => {
  // Realtime Database uses firebaseio.com in us-central1 and firebasedatabase.app
  // everywhere else, including asia-southeast1. Without both, the browser blocks
  // responder live locations.
  it.each(config.hosting.map((hosting) => [hosting.target, hosting] as const))(
    '%s can reach Realtime Database in any region',
    (_target, hosting) => {
      expect(sources(hosting, 'connect-src')).toEqual(
        expect.arrayContaining([
          'https://*.firebaseio.com',
          'wss://*.firebaseio.com',
          'https://*.firebasedatabase.app',
          'wss://*.firebasedatabase.app',
        ]),
      )
    },
  )

  // Recordings of the live camera stay on the phone, and play from there.
  it('lets the responder site play the videos on the phone, and no others', () => {
    const responder = config.hosting.find(({ target }) => target === 'responder')
    expect(responder && sources(responder, 'media-src')).toEqual(["'self'", 'blob:'])
  })
})
