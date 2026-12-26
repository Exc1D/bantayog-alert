/** Small JSON values kept on this phone only. Never sent anywhere. */
export function readFromPhone(key: string): unknown {
  try {
    const saved = localStorage.getItem(key)
    return saved === null ? null : (JSON.parse(saved) as unknown)
  } catch {
    return null
  }
}

export function saveToPhone(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (err: unknown) {
    // Storage full or blocked: the screen still works for this visit.
    console.error(`[phone-store] could not save ${key}:`, err)
  }
}
