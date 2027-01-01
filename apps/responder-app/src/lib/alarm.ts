/**
 * The sound while the app is open. The phone's own notification rings when it is
 * not. No sound file: it must also ring without signal.
 */

let audio: AudioContext | undefined

/** Browsers stay silent until the page was touched once. */
export function allowSound(): () => void {
  const unlock = () => {
    try {
      audio ??= new AudioContext()
      if (audio.state === 'suspended') void audio.resume()
    } catch (err) {
      console.warn('[alarm] this phone cannot make a sound here', err)
    }
  }
  document.addEventListener('pointerdown', unlock)
  document.addEventListener('keydown', unlock)
  return () => {
    document.removeEventListener('pointerdown', unlock)
    document.removeEventListener('keydown', unlock)
  }
}

const LOUD = 0.35
const SOFTEST = 0.12
/** A sudden alarm makes the heart race. One that rises wakes as well, and leaves a clearer head. */
const RISES_S = 4

/** From soft to as loud as it gets, `since` seconds after it began. */
export const loudness = (since: number) =>
  LOUD * Math.min(1, SOFTEST + ((1 - SOFTEST) * since) / RISES_S)

function tone(
  from: number,
  hertz: number,
  seconds: number,
  loud = LOUD,
  type: OscillatorType = 'square',
) {
  if (audio?.state !== 'running') return
  const start = audio.currentTime + from
  const sound = audio.createOscillator()
  const volume = audio.createGain()
  sound.type = type
  sound.frequency.value = hertz
  volume.gain.setValueAtTime(loud, start)
  volume.gain.setValueAtTime(0, start + seconds)
  sound.connect(volume).connect(audio.destination)
  sound.start(start)
  sound.stop(start + seconds)
}

function buzz(pattern: number[]) {
  // Not on an iPhone.
  if ('vibrate' in navigator) navigator.vibrate(pattern)
}

/** Three short beeps: something changed. */
function beep(): void {
  for (const at of [0, 0.25, 0.5]) tone(at, 1_050, 0.15, LOUD * (0.5 + at))
  buzz([200, 100, 200, 100, 200])
}

/** Felt through a glove: this tap counted. */
export const tick = (): void => {
  buzz([18])
}

/** A hold on SOS that was too short. They feel that it did not go out. */
export const buzzMissed = (): void => {
  buzz([250, 120, 250])
}

/** Three soft notes up, nothing like a call. Only in practice. */
export function cheer(): void {
  for (const [i, hertz] of [523, 659, 784].entries()) {
    tone(i * 0.13, hertz, 0.2, LOUD * 0.5, 'triangle')
  }
  buzz([30, 60, 30])
}

/** Somebody at the office starts to look. Two soft notes, and a buzz on the chest. */
export function lookedAt(): void {
  tone(0, 660, 0.14, LOUD * 0.5, 'triangle')
  tone(0.18, 880, 0.2, LOUD * 0.5, 'triangle')
  buzz([60, 80, 60])
}

const BEEP_AGAIN_MS = 15_000

/** On a motorcycle three beeps are missed. It says so again until somebody has read it. */
export function keepBeeping(times = Infinity): () => void {
  let left = times - 1
  beep()
  const timer = setInterval(() => {
    if (left <= 0) return
    left -= 1
    beep()
  }, BEEP_AGAIN_MS)
  return () => {
    clearInterval(timer)
  }
}

const EVERY_MS = 2_400

/** Rings until it is stopped, like a phone, or only so many times. It rises, and then stays loud. */
export function ring(times = Infinity, loud = 1): () => void {
  let left = times
  let since = 0
  const once = () => {
    if (left <= 0) return
    left -= 1
    for (const at of [0, 0.5, 1, 1.5]) {
      tone(at, at % 1 === 0 ? 960 : 720, 0.45, loudness(since + at) * loud)
    }
    since += EVERY_MS / 1_000
    buzz([500, 200, 500, 200, 500])
  }
  once()
  const timer = setInterval(once, EVERY_MS)
  return () => {
    clearInterval(timer)
    buzz([])
  }
}
