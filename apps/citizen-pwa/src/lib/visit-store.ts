import { useEffect, useState } from 'react'
import { isQuotaExceededError, isSecurityError } from '../utils/storage-errors.js'

// Kept for this visit only: a cheap phone reloads the page when memory runs
// low, but the next person on a shared phone must not find these answers.

export function readVisit(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch (err: unknown) {
    if (!isSecurityError(err)) console.warn(`[visit-store] could not read ${key}`, err)
    return null
  }
}

export function saveVisit(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value)
  } catch (err: unknown) {
    if (!isQuotaExceededError(err) && !isSecurityError(err)) {
      console.warn(`[visit-store] could not save ${key}`, err)
    }
  }
}

const ANSWERS_PREFIX = 'bantayog.report.answers.'

function readAnswers(key: string): object | null {
  try {
    const saved: unknown = JSON.parse(readVisit(ANSWERS_PREFIX + key) ?? 'null')
    return typeof saved === 'object' ? saved : null
  } catch {
    return null
  }
}

/** useState for unfinished report answers, still there after a reload. */
export function useRememberedAnswers<T extends object>(
  key: string,
  initial: T,
): [T, (part: Partial<T>) => void] {
  const [answers, setAnswers] = useState<T>(() => ({ ...initial, ...readAnswers(key) }))
  useEffect(() => {
    saveVisit(ANSWERS_PREFIX + key, JSON.stringify(answers))
  }, [key, answers])
  return [
    answers,
    (part) => {
      setAnswers((current) => ({ ...current, ...part }))
    },
  ]
}

/** Once a report is sent or left, the next one starts empty. */
export function forgetReportAnswers(): void {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(ANSWERS_PREFIX)) sessionStorage.removeItem(key)
    }
  } catch (err: unknown) {
    if (!isSecurityError(err)) console.warn('[visit-store] could not forget the answers', err)
  }
}
