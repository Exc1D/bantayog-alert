import type { ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { showToCitizens } from '../../data/actions'
import { useAction } from '../../ui/Notices'
import { Button, Tag } from '../../ui/ui'
import { usePaused } from '../../ui/usePaused'

/** Something citizens can see, whether they see it now, and the buttons to change that. */
export function Item({
  title,
  meta,
  body,
  facts = [],
  shown,
  tag,
  note,
  children,
}: {
  title: string
  meta: string
  body: string
  /** Said before the words, each on its own line. */
  facts?: string[]
  shown: boolean
  tag?: ReactNode
  /** Said about it, right under the words. */
  note?: ReactNode
  children: ReactNode
}) {
  return (
    <li className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-bold">{title}</p>
        <Tag tone={shown ? 'good' : 'quiet'}>
          {shown ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
          {shown ? 'Citizens see this' : 'Hidden'}
        </Tag>
        {tag}
      </div>
      <p className="mt-0.5 text-[14px] text-quiet">{meta}</p>
      {facts.map((fact) => (
        <p key={fact} className="mt-1 font-semibold">
          {fact}
        </p>
      ))}
      <p className="mt-2 whitespace-pre-wrap break-words">{body || 'No text.'}</p>
      {note}
      <div className="mt-3 flex flex-wrap gap-2">{children}</div>
    </li>
  )
}

export function ShowHide({
  surface,
  id,
  shown,
  about,
}: {
  surface: 'feed' | 'alerts'
  id: string
  shown: boolean
  about: string
}) {
  const [busy, run] = useAction()
  const [paused] = usePaused(String(shown))
  return (
    <Button
      busy={busy}
      paused={paused}
      aria-label={`${shown ? 'Hide from citizens' : 'Show again'}: ${about}`}
      onClick={() => {
        void run(
          () => showToCitizens(surface, id, !shown),
          shown ? 'Citizens no longer see it.' : 'Citizens can see it again.',
        )
      }}
    >
      {shown ? 'Hide from citizens' : 'Show again'}
    </Button>
  )
}
