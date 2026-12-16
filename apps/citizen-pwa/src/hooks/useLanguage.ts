import { useCallback, useSyncExternalStore } from 'react'
import { translate, type Language, type MessageKey } from '../utils/translations.js'

const STORAGE_KEY = 'bantayog_language'

// One choice for the whole app, held here so every mounted screen switches in
// the same render. Kept in memory as well as localStorage: a phone with
// storage full or blocked still switches for this visit.
let current: Language | null = null
const listeners = new Set<() => void>()

function readSavedLanguage(): Language | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved === 'en' || saved === 'fil' ? saved : null
  } catch {
    return null
  }
}

// The first supported language in the phone's preference order. Tagalog
// ('tl') phones get Filipino too.
function detectLanguage(): Language {
  const preferred = navigator.languages.length > 0 ? navigator.languages : [navigator.language]
  for (const tag of preferred) {
    if (/^(fil|tl)\b/i.test(tag)) return 'fil'
    if (/^en\b/i.test(tag)) return 'en'
  }
  return 'en'
}

export function getLanguage(): Language {
  current ??= readSavedLanguage() ?? detectLanguage()
  return current
}

export function setLanguage(language: Language): void {
  current = language
  try {
    localStorage.setItem(STORAGE_KEY, language)
  } catch (err: unknown) {
    console.error('[language] could not save the language choice:', err)
  }
  document.documentElement.lang = language
  for (const notify of listeners) notify()
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

export function useLanguage() {
  const language = useSyncExternalStore(subscribe, getLanguage, getLanguage)
  const t = useCallback(
    (key: MessageKey, vars?: Readonly<Record<string, string | number>>) =>
      translate(language, key, vars),
    [language],
  )
  return { language, setLanguage, t }
}
