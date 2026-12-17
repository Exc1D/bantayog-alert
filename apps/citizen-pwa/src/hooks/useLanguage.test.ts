import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const STORAGE_KEY = 'bantayog_language'

async function loadFresh() {
  vi.resetModules()
  return import('./useLanguage.js')
}

function preferLanguages(languages: string[]) {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages)
}

describe('useLanguage', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.lang = 'en'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('starts in Filipino when the phone prefers Filipino or Tagalog over English', async () => {
    preferLanguages(['tl-PH', 'en-US'])
    const { useLanguage } = await loadFresh()
    expect(renderHook(() => useLanguage()).result.current.language).toBe('fil')
  })

  it('starts in English when English comes first', async () => {
    preferLanguages(['en-PH', 'fil'])
    const { useLanguage } = await loadFresh()
    expect(renderHook(() => useLanguage()).result.current.language).toBe('en')
  })

  it('keeps a saved choice over the phone preference', async () => {
    preferLanguages(['en-US'])
    localStorage.setItem(STORAGE_KEY, 'fil')
    const { useLanguage } = await loadFresh()
    expect(renderHook(() => useLanguage()).result.current.language).toBe('fil')
  })

  it('switches every reader at once and saves the choice', async () => {
    preferLanguages(['en-US'])
    const { useLanguage } = await loadFresh()
    const first = renderHook(() => useLanguage())
    const second = renderHook(() => useLanguage())
    expect(first.result.current.t('settings.title')).toBe('Settings')

    act(() => {
      first.result.current.setLanguage('fil')
    })

    expect(second.result.current.language).toBe('fil')
    expect(second.result.current.t('settings.title')).toBe('Mga Setting')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('fil')
    // Every screen follows the choice, so the page as a whole says so too:
    // screen readers pick their Filipino voice from <html lang>.
    expect(document.documentElement.lang).toBe('fil')
  })

  it('marks the page in the language it starts in', async () => {
    preferLanguages(['tl-PH', 'en-US'])
    await loadFresh()
    expect(document.documentElement.lang).toBe('fil')
  })

  it('follows a choice made in another tab', async () => {
    preferLanguages(['en-US'])
    const { useLanguage } = await loadFresh()
    const { result } = renderHook(() => useLanguage())

    act(() => {
      localStorage.setItem(STORAGE_KEY, 'fil')
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: 'fil' }))
    })

    expect(result.current.language).toBe('fil')
    expect(document.documentElement.lang).toBe('fil')
  })

  it('translates late replies into the language chosen since the request began', async () => {
    preferLanguages(['en-US'])
    const { useLanguage } = await loadFresh()
    const { result } = renderHook(() => useLanguage())
    const tFromBeforeTheSwitch = result.current.t

    act(() => {
      result.current.setLanguage('fil')
    })

    expect(tFromBeforeTheSwitch('settings.title')).toBe('Mga Setting')
  })

  it('still switches for this visit when the choice cannot be saved', async () => {
    preferLanguages(['en-US'])
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { useLanguage } = await loadFresh()
    const { result } = renderHook(() => useLanguage())

    act(() => {
      result.current.setLanguage('fil')
    })

    expect(result.current.language).toBe('fil')
  })
})
