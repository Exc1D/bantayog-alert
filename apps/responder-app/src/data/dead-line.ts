import { useEffect, useState } from 'react'
import { disableNetwork, enableNetwork } from 'firebase/firestore'
import { db, LINE_CHECK_URL } from '../app/firebase'

/**
 * The phone shows bars, and nothing gets through. Firestore believes for minutes
 * that it is connected, and "you can be called" would be a lie. So the place where
 * the calls come from is asked for a sign of life while the app is on the screen,
 * and at once when an update did not get through. This reads no data and costs nothing.
 */
const EVERY_MS = 20_000
const AGAIN_MS = 5_000
const PATIENCE_MS = 7_000
/** Once can be bad luck, so a second one goes out before the first is given up. */
const SECOND_MS = 3_000

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function isAlive(): Promise<boolean> {
  const first = isAnswered(PATIENCE_MS)
  const second = wait(SECOND_MS).then(() => isAnswered(PATIENCE_MS - SECOND_MS))
  return (await Promise.race([first.then((yes) => yes || second), second])) || first
}

async function isAnswered(patience: number): Promise<boolean> {
  const stop = new AbortController()
  const timer = setTimeout(() => {
    stop.abort()
  }, patience)
  try {
    // no-cors: what it answers does not matter, and the browser would hide it anyway.
    await fetch(LINE_CHECK_URL, { mode: 'no-cors', cache: 'no-store', signal: stop.signal })
    return true
  } catch {
    // This is the finding, not a failure.
    return false
  } finally {
    clearTimeout(timer)
  }
}

let checkNow: (() => void) | undefined
/** Something did not get through: do not wait for the next look. */
export const suspectLine = () => {
  checkNow?.()
}

/** Without this Firestore keeps waiting on the line that died. */
let opening: Promise<void> | undefined
async function openNewLine() {
  opening ??= disableNetwork(db)
    .then(() => enableNetwork(db))
    .finally(() => {
      opening = undefined
    })
  await opening
}

/** The server took something, and the line that shows it stays quiet. */
export const renewLine = () => {
  openNewLine().catch((err: unknown) => {
    console.error('[line] could not open a new line', err)
  })
}

export function useDeadLine(): boolean {
  const [isDead, setIsDead] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let state: 'waiting' | 'asking' | 'over' = 'waiting'
    let wasDead = false

    async function check() {
      if (state !== 'waiting') return
      state = 'asking'
      clearTimeout(timer)
      const hasLine = await isAlive()
      if (wasDead && hasLine) await openNewLine()
      wasDead = !hasLine
      plan(hasLine)
    }
    function plan(hasLine: boolean) {
      if (state === 'over') return
      state = 'waiting'
      setIsDead(!hasLine)
      if (document.visibilityState === 'visible') {
        timer = setTimeout(run, hasLine ? EVERY_MS : AGAIN_MS)
      }
    }
    const run = () => {
      check().catch((err: unknown) => {
        console.error('[line] could not open a new line', err)
        plan(false)
      })
    }
    const onShow = () => {
      if (document.visibilityState === 'visible') run()
      else clearTimeout(timer)
    }
    checkNow = run
    run()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      state = 'over'
      checkNow = undefined
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [])
  return isDead
}
