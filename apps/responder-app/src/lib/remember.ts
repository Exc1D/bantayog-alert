/** Small things kept on this phone, so that they are there without signal. */

const PREFIX = 'bantayog.responder.'

export function recall(name: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + name) ?? 'null') as unknown
  } catch (err) {
    console.warn('[remember] could not read', name, err)
    return null
  }
}

/** null takes it away. */
export function remember(name: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(PREFIX + name)
    else localStorage.setItem(PREFIX + name, JSON.stringify(value))
  } catch (err) {
    console.warn('[remember] could not save', name, err)
  }
}

/** Takes away everything whose name begins like this, except what is still needed. */
export function forgetAll(beginning: string, except: string[] = []): void {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(PREFIX + beginning))
    .map((key) => key.slice(PREFIX.length))
    .filter((name) => !except.includes(name))
    .forEach((name) => {
      remember(name, null)
    })
}
