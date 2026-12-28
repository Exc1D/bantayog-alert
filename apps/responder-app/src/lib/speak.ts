import { currentLanguage } from './language'

/** The voices of the phone itself: they cost nothing and work without signal. */
const VOICES = { en: ['en'], fil: ['fil', 'tl'] }

const speech = () => (typeof speechSynthesis === 'undefined' ? undefined : speechSynthesis)

function voice(): SpeechSynthesisVoice | undefined {
  const wanted = VOICES[currentLanguage()]
  return speech()
    ?.getVoices()
    .find(({ lang }) => wanted.includes(lang.toLowerCase().split(/[-_]/)[0] ?? ''))
}

/** A voice that reads Filipino as if it were English helps nobody. */
export const canSpeak = () => voice() !== undefined

/** The list of voices comes a moment after the page. */
export function onVoices(changed: () => void): () => void {
  speech()?.addEventListener('voiceschanged', changed)
  return () => {
    speech()?.removeEventListener('voiceschanged', changed)
  }
}

/** Says it now. A second tap stops it, or says it from the start again. */
export function speak(words: string): void {
  const phone = speech()
  const found = voice()
  if (!phone || !found) return
  const wasSpeaking = phone.speaking
  phone.cancel()
  if (wasSpeaking) return
  const saying = new SpeechSynthesisUtterance(words)
  saying.voice = found
  saying.lang = found.lang
  // A little slower: there is a siren, a motor or rain.
  saying.rate = 0.9
  phone.speak(saying)
}

export const stopSpeaking = () => speech()?.cancel()
