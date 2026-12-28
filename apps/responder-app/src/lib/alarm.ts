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

function tone(from: number, hertz: number, seconds: number) {
  if (audio?.state !== 'running') return
  const start = audio.currentTime + from
  const sound = audio.createOscillator()
  const volume = audio.createGain()
  sound.type = 'square'
  sound.frequency.value = hertz
  volume.gain.setValueAtTime(0.35, start)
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
  for (const at of [0, 0.25, 0.5]) tone(at, 1_050, 0.15)
  buzz([200, 100, 200, 100, 200])
}

const BEEP_AGAIN_MS = 15_000

/** On a motorcycle three beeps are missed. It says so again until somebody has read it. */
export function keepBeeping(): () => void {
  beep()
  const timer = setInterval(beep, BEEP_AGAIN_MS)
  return () => {
    clearInterval(timer)
  }
}

const EVERY_MS = 2_400

/** Rings until it is stopped, like a phone, or only so many times. */
export function ring(times = Infinity): () => void {
  let left = times
  const once = () => {
    if (left <= 0) return
    left -= 1
    for (const at of [0, 0.5, 1, 1.5]) tone(at, at % 1 === 0 ? 960 : 720, 0.45)
    buzz([500, 200, 500, 200, 500])
  }
  once()
  const timer = setInterval(once, EVERY_MS)
  return () => {
    clearInterval(timer)
    buzz([])
  }
}
