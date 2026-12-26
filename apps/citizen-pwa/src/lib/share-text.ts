/** The phone's share sheet, or the clipboard where there is none. */
export async function shareText(
  text: string,
): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if ('share' in navigator) {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled'
      console.warn('[shareText] could not open the share sheet', err)
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
