import { motion, AnimatePresence } from 'framer-motion'
import { CheckCircle2, CircleAlert, Info } from 'lucide-react'
import { useLanguage } from '../hooks/useLanguage.js'
import { useReducedMotion } from '../hooks/useReducedMotion.js'
import { useUIStore, type ToastMessage } from '../lib/store.js'

const LOOKS: Record<ToastMessage['type'], { Icon: typeof Info; className: string }> = {
  success: { Icon: CheckCircle2, className: 'bg-surface-900' },
  error: { Icon: CircleAlert, className: 'bg-danger-600' },
  info: { Icon: Info, className: 'bg-surface-900' },
}

/** The one message bar of the app. See useToast. */
export function Toast() {
  const toast = useUIStore((state) => state.toast)
  const { language } = useLanguage()
  const prefersReducedMotion = useReducedMotion()
  const look = toast ? LOOKS[toast.type] : null
  return (
    <AnimatePresence>
      {toast && look ? (
        <motion.p
          key={toast.message}
          role={toast.type === 'error' ? 'alert' : 'status'}
          lang={language}
          className={`fixed bottom-24 left-4 right-4 z-[10001] m-0 mx-auto flex max-w-md items-center gap-3 rounded-2xl px-4 py-3.5 text-base font-bold leading-snug text-white shadow-lg ${look.className}`}
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.3 }}
        >
          <look.Icon size={22} aria-hidden="true" className="shrink-0" />
          {toast.message}
        </motion.p>
      ) : null}
    </AnimatePresence>
  )
}
