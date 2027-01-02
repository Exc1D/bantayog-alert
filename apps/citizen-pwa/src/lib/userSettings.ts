const KEY_AUTO_LOCATION = 'bantayog_location_auto'

function readBool(key: string, defaultValue: boolean): boolean {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return defaultValue
    return raw === 'true'
  } catch {
    return defaultValue
  }
}

export function getAutoLocationEnabled(): boolean {
  return readBool(KEY_AUTO_LOCATION, true)
}

export const SETTINGS_KEYS = {
  autoLocation: KEY_AUTO_LOCATION,
} as const
