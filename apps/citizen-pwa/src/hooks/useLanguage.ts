import { useSyncExternalStore } from 'react'
import { translate, type Language, type MessageKey } from '../utils/translations.js'

const STORAGE_KEY = 'bantayog_language'

// One choice for the whole app, held here so every mounted screen switches in
// the same render. Kept in memory as well as localStorage: a phone with
// storage full or blocked still switches for this visit.
//
// <html lang> follows the choice: every screen is translated, and screen
// readers pick their voice from it. Screens also mark their own root, and
// Filipino glosses inside English text keep their own lang="fil".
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

function markDocumentLanguage(language: Language): void {
  document.documentElement.lang = language
}

// Before the first render, so the page never announces itself in the wrong language.
markDocumentLanguage(getLanguage())

export function setLanguage(language: Language): void {
  current = language
  markDocumentLanguage(language)
  try {
    localStorage.setItem(STORAGE_KEY, language)
  } catch (err: unknown) {
    console.error('[language] could not save the language choice:', err)
  }
  for (const notify of listeners) notify()
}

// A choice made in another open tab of the app.
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY) return
  current = readSavedLanguage() ?? detectLanguage()
  markDocumentLanguage(current)
  for (const notify of listeners) notify()
})

export function subscribeToLanguage(onChange: () => void): () => void {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

// Reads the live choice: a toast for a request that finishes after a language
// switch uses the new language. Every caller re-renders on a switch through
// useLanguage(), which is what makes rendered text follow.
function t(key: MessageKey, vars?: Readonly<Record<string, string | number>>): string {
  return translate(getLanguage(), key, vars)
}

export function useLanguage() {
  const language = useSyncExternalStore(subscribeToLanguage, getLanguage, getLanguage)
  return { language, setLanguage, t }
}
