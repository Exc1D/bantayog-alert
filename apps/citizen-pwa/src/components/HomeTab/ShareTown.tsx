import { useRef, useState } from 'react'
import { Share2 } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useToast } from '../../hooks/useToast.js'
import { shareText } from '../../lib/share-text.js'
import { drawTownCard } from '../../lib/town-card.js'
import type { MessageKey } from '../../utils/translations.js'
import { statusMessage } from './town-message.js'
import type { TownStatus } from './town-status.js'

const WHEN = new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

/** Only news that was just checked may travel: a picture in a chat cannot correct itself. */
function sourceOf(
  status: TownStatus,
  checkedAt: number | null,
): { key: MessageKey; at: number } | null {
  if (status.kind === 'alert') return { key: 'home.share.alert', at: status.alert.publishedAt }
  if (checkedAt === null) return null
  if (status.kind === 'quiet') return { key: 'home.share.quiet', at: checkedAt }
  if (status.kind === 'active' && !status.isStale)
    return { key: 'home.share.active', at: checkedAt }
  return null
}

/** Sends the town picture and its one sentence to family, the way news already travels. */
export function ShareTown({
  status,
  place,
  now,
  checkedAt,
}: {
  status: TownStatus
  place: string
  now: number
  checkedAt: number | null
}) {
  const { t } = useLanguage()
  const { toast } = useToast()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const source = sourceOf(status, checkedAt)
  if (!source) return null

  const { title, body = '' } = statusMessage(status, { place, now, checkedAt }, t)
  const nearby = 'alertElsewhere' in status ? status.alertElsewhere : null
  // "25 minutes ago" would be wrong by the time someone reads it.
  const news = nearby ? t('home.share.nearby', { title: nearby.title }) : ''
  const card = {
    town: `${place}, Camarines Norte`,
    title,
    body: status.kind === 'alert' ? body : news,
    source: t(source.key, { time: WHEN.format(source.at) }),
  }

  async function draw(): Promise<File | undefined> {
    const header = buttonRef.current?.closest('header')
    const scene = header?.querySelector<SVGSVGElement>('svg[data-sky]')
    const bantay = header?.querySelector<SVGSVGElement>('svg.bantay')
    if (!scene || !bantay) return undefined
    try {
      return await drawTownCard({ ...card, scene, bantay })
    } catch (err: unknown) {
      // The words still go out without the picture.
      console.warn('[home] could not draw the town card:', err)
      return undefined
    }
  }

  async function share(): Promise<void> {
    setIsDrawing(true)
    const picture = await draw()
    const words = [card.title, card.body, card.source, window.location.origin]
    const result = await shareText(words.filter(Boolean).join('\n'), picture)
    setIsDrawing(false)
    if (result === 'copied') toast(t('secret.copied'), 'success')
    if (result === 'failed') toast(t('home.share.failed'), 'error')
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={t('home.share')}
      disabled={isDrawing}
      onClick={() => void share()}
      className="flex h-11 w-11 items-center justify-center rounded-full border-0 bg-white text-surface-900 large:hidden"
    >
      <Share2 size={21} aria-hidden="true" />
    </button>
  )
}
