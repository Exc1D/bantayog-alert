import { useEffect, useRef, useState } from 'react'

const RETRY_MS = 5_000
const REFUSED = ['permission-denied', 'storage/unauthorized']

export interface Read<T> {
  /** Undefined until the server has answered. Never the same as "there is none". */
  value: T | undefined
  /** This account may not read it. */
  refused: boolean
  /** It did not work so far. It is asked again. */
  failing: boolean
}

/**
 * Reads something once, and keeps asking until there is an answer: a page that is
 * opened without a line must not stay half empty after the line is back. `read`
 * has to fail without a line, and not answer from an empty memory. `key` says
 * what is read; null reads nothing.
 */
export function useRead<T>(key: string | null, read: () => Promise<T>): Read<T> {
  const [result, setResult] = useState<Read<T> & { key: string | null }>()
  const latest = useRef(read)
  useEffect(() => {
    latest.current = read
  })

  useEffect(() => {
    if (key === null) return
    let current = true
    let retry: ReturnType<typeof setTimeout> | undefined
    const ask = async () => {
      try {
        const value = await latest.current()
        if (current) setResult({ key, value, refused: false, failing: false })
      } catch (err) {
        console.warn(`[read] ${key}`, err)
        // `current` changes while the server is asked.
        if (!current) return
        const refused = REFUSED.includes(String((err as { code?: unknown } | null)?.code))
        setResult({ key, value: undefined, refused, failing: !refused })
        if (!refused) retry = setTimeout(() => void ask(), RETRY_MS)
      }
    }
    void ask()
    return () => {
      current = false
      clearTimeout(retry)
    }
  }, [key])

  // Never show one answer under another name.
  const known = result?.key === key ? result : undefined
  return {
    value: known?.value,
    refused: known?.refused ?? false,
    failing: known?.failing ?? false,
  }
}
