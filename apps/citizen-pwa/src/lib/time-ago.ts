import type { MessageKey } from '../utils/translations.js'

/** Compact relative time as a message key and count: t(key, { count }) -> "5m ago". */
export function compactTimeKey(ts: number, now = Date.now()): { key: MessageKey; count: number } {
  const minutes = Math.floor((now - ts) / 60000)
  if (minutes < 1) return { key: 'agoShort.justNow', count: 0 }
  if (minutes < 60) return { key: 'agoShort.minutes', count: minutes }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return { key: 'agoShort.hours', count: hours }
  return { key: 'agoShort.days', count: Math.floor(hours / 24) }
}

/**
 * Spelled-out relative time for detail surfaces, as a message key and count:
 * render with t(key, { count }) -> "5 minutes ago" / "5 minuto na ang nakalipas".
 */
export function relativeTimeKey(ts: number, now = Date.now()): { key: MessageKey; count: number } {
  const minutes = Math.floor((now - ts) / 60000)
  if (minutes < 1) return { key: 'ago.justNow', count: 0 }
  if (minutes < 60)
    return { key: minutes === 1 ? 'ago.minuteOne' : 'ago.minuteMany', count: minutes }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return { key: hours === 1 ? 'ago.hourOne' : 'ago.hourMany', count: hours }
  const days = Math.floor(hours / 24)
  return { key: days === 1 ? 'ago.dayOne' : 'ago.dayMany', count: days }
}
