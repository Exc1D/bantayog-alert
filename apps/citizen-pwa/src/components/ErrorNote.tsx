import { TriangleAlert } from 'lucide-react'
import { useLanguage } from '../hooks/useLanguage.js'
import type { MessageKey } from '../utils/translations.js'

/** Something the person asked for did not work, and what to do about it. */
export function ErrorNote({ message }: { message: MessageKey }) {
  const { t } = useLanguage()
  return (
    <p
      role="alert"
      className="m-0 flex items-start gap-2.5 rounded-2xl bg-[#FFE9E2] px-4 py-3 text-left text-base font-bold leading-snug text-surface-900"
    >
      <TriangleAlert size={22} aria-hidden="true" className="shrink-0 text-danger-600" />
      {t(message)}
    </p>
  )
}
