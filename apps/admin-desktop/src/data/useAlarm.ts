import { useCallback, useEffect, useRef, useState } from 'react'

const REPEAT_MS = 8_000
const QUIET_MS = 10 * 60_000

/** Two rising notes: short enough to talk over, hard to mistake for a chat app. */
function ring(context: AudioContext) {
  ;[740, 988].forEach((frequency, i) => {
    const start = context.currentTime + i * 0.22
    const note = context.createOscillator()
    const volume = context.createGain()
    note.frequency.value = frequency
    volume.gain.setValueAtTime(0.35, start)
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.45)
    note.connect(volume).connect(context.destination)
    note.start(start)
    note.stop(start + 0.45)
  })
}

interface Alarm {
  /** Nothing can be heard until someone clicks: browsers block sound before that. */
  blocked: boolean
  quietUntil: number
  turnOn: () => void
  quietForAWhile: () => void
}

/**
 * Rings for every ID in `urgent`, again and again, until someone opens it or it
 * is no longer waiting. Works when the tab is in the background. It can be made
 * quiet for ten minutes but never switched off for good, because a muted
 * control room looks exactly like a calm one. Anything new in `arrivals` rings
 * once.
 */
export function useAlarm(urgent: string[], arrivals: string[]): Alarm {
  const audio = useRef<AudioContext | null>(null)
  const [blocked, setBlocked] = useState(false)
  const [quietUntil, setQuietUntil] = useState(0)

  const wake = useCallback(async () => {
    try {
      audio.current ??= new AudioContext()
      if (audio.current.state === 'suspended') await audio.current.resume()
      setBlocked(audio.current.state !== 'running')
    } catch {
      setBlocked(true)
    }
  }, [])

  // The first click or key press anywhere is enough to allow sound.
  useEffect(() => {
    const onGesture = () => void wake()
    window.addEventListener('pointerdown', onGesture)
    window.addEventListener('keydown', onGesture)
    return () => {
      window.removeEventListener('pointerdown', onGesture)
      window.removeEventListener('keydown', onGesture)
    }
  }, [wake])

  const ringing = urgent.join(',')
  useEffect(() => {
    if (!ringing) return
    const sound = () => {
      if (Date.now() < quietUntil) return
      try {
        audio.current ??= new AudioContext()
        if (audio.current.state === 'running') ring(audio.current)
        else setBlocked(true)
      } catch {
        // A computer without sound must still show everything.
        setBlocked(true)
      }
    }
    sound()
    const timer = setInterval(sound, REPEAT_MS)
    return () => {
      clearInterval(timer)
    }
  }, [ringing, quietUntil])

  const known = useRef<Set<string> | null>(null)
  const arrived = arrivals.join(',')
  useEffect(() => {
    const now = arrived.split(',').filter(Boolean)
    const fresh = known.current !== null && now.some((id) => !known.current?.has(id))
    known.current = new Set([...(known.current ?? []), ...now])
    if (fresh && Date.now() >= quietUntil && audio.current?.state === 'running') {
      ring(audio.current)
    }
  }, [arrived, quietUntil])

  return {
    blocked: blocked && ringing !== '',
    quietUntil,
    turnOn: () => {
      setQuietUntil(0)
      void wake()
    },
    quietForAWhile: () => {
      setQuietUntil(Date.now() + QUIET_MS)
    },
  }
}
