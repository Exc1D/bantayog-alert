import { useSyncExternalStore } from 'react'
import { recall, remember } from './remember'
import { FILIPINO, type Words } from './filipino'

export type Language = 'en' | 'fil'

/** The same names as in public/sw.js, which cannot read localStorage. */
const FOR_ALERTS = 'bantayog_answers'
const LANGUAGE = '/language'

/** The phone's own first language, of the two we have. */
function ofThisPhone(): Language {
  const first = navigator.languages.find((tag) => /^(en|fil|tl)\b/i.test(tag))
  return first && !/^en\b/i.test(first) ? 'fil' : 'en'
}

const saved = recall('language')
let current: Language = saved === 'en' || saved === 'fil' ? saved : ofThisPhone()
const listeners = new Set<() => void>()

function show() {
  document.documentElement.lang = current
  if (!('caches' in window)) return
  caches
    .open(FOR_ALERTS)
    .then((cache) => cache.put(LANGUAGE, new Response(current)))
    .catch((err: unknown) => {
      console.warn('[language] alerts stay in English', err)
    })
}
show()

export function setLanguage(language: Language): void {
  current = language
  remember('language', language)
  show()
  listeners.forEach((listener) => {
    listener()
  })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export const currentLanguage = (): Language => current

/** The whole app is drawn again when this changes, so `t` may be called anywhere. */
export const useLanguage = (): Language => useSyncExternalStore(subscribe, currentLanguage)

/** Words that may not be ours, such as the name of an office. */
export const translated = (words: string): string =>
  current === 'fil' ? ((FILIPINO as Record<string, string>)[words] ?? words) : words

/** What the screen says, in the language of the person. {x} is filled in from `values`. */
export function t(words: Words, values: Record<string, string | number> = {}): string {
  return Object.entries(values).reduce(
    (text, [name, value]) => text.replace(`{${name}}`, () => String(value)),
    translated(words),
  )
}
