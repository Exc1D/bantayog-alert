type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed'

/** The phone's share sheet, or the clipboard where there is none. A picture goes along where it can. */
export async function shareText(text: string, picture?: File): Promise<ShareResult> {
  if ('share' in navigator) {
    const files = picture ? [picture] : []
    try {
      const canSendPicture = files.length > 0 && navigator.canShare({ files })
      await navigator.share(canSendPicture ? { text, files } : { text })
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
