import { recall, remember } from './remember'

/** Night is dark. Sun is black on white, which can still be read in hard sunlight. */
export type Look = 'night' | 'sun'

export function currentLook(): Look {
  return document.documentElement.dataset.look === 'sun' ? 'sun' : 'night'
}

export function setLook(look: Look): void {
  document.documentElement.dataset.look = look
  remember('look', look)
}

export function restoreLook(): void {
  if (recall('look') === 'sun') document.documentElement.dataset.look = 'sun'
}
