import { useUIStore, type ToastMessage } from '../lib/store.js'

const VISIBLE_MS = 5000

let timer: ReturnType<typeof setTimeout> | undefined

function toast(message: string, type: ToastMessage['type'] = 'info'): void {
  clearTimeout(timer)
  const { setToast, clearToast } = useUIStore.getState()
  setToast({ message, type })
  timer = setTimeout(clearToast, VISIBLE_MS)
}

/** Short messages. The app draws them once, above every screen, so none can get lost. */
export function useToast(): { toast: typeof toast } {
  return { toast }
}
