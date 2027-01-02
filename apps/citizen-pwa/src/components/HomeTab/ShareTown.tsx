import { useRef, useState } from 'react'
import { Share2 } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useToast } from '../../hooks/useToast.js'
import { shareText } from '../../lib/share-text.js'
import { drawTownCard } from '../../lib/town-card.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import type { MessageKey } from '../../utils/translations.js'
import type { PublicIncident } from '../MapTab/types.js'
import { windNote } from '../SignalGuide.js'
import { statusMessage } from './town-message.js'
import { titleElsewhere, type TownStatus } from './town-status.js'

type Translate = ReturnType<typeof useLanguage>['t']

const MAX_LINES = 3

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

/**
 * What family asks next. For reports that is "where?". Never "25 minutes ago":
 * that would be wrong by the time someone reads it.
 */
function detailsOf(status: TownStatus, body: string, t: Translate): string {
  if (status.kind === 'alert') return [...(status.alert.facts ?? []), body].join('\n')
  if (status.kind === 'active') return whereOf(status.incidents, t)
  if (status.kind !== 'quiet') return ''
  const { alertElsewhere: nearby, noAllClear: unsaid } = status
  return [
    unsaid && t('home.now.noAllClear', { title: titleElsewhere(unsaid) }),
    nearby && t('home.share.nearby', { title: titleElsewhere(nearby) }),
  ]
    .filter(Boolean)
    .join('\n')
}

function whereOf(incidents: readonly PublicIncident[], t: Translate): string {
  const barangays = new Map<string, Set<string>>()
  for (const { reportType, barangayId } of incidents) {
    const names = barangays.get(reportType) ?? new Set()
    if (barangayId !== 'unknown') names.add(barangayId)
    barangays.set(reportType, names)
  }
  return [...barangays]
    .slice(0, MAX_LINES)
    .map(([type, names]) =>
      [t(getHazardTypePresentation(type).labelKey), [...names].join(', ')]
        .filter(Boolean)
        .join(': '),
    )
    .join('\n')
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

  const { title, body = '', warning = '' } = statusMessage(status, { place, now, checkedAt }, t)
  const signal = status.kind === 'alert' ? status.signal : null
  const card = {
    town: `${place}, Camarines Norte`,
    title,
    warning,
    body: detailsOf(status, body, t),
    source: t(source.key, { time: WHEN.format(source.at), shared: WHEN.format(now) }),
    notMap: t('home.scene.notMap'),
    // Broken roofs in a chat must not be read as news.
    wind: signal ? windNote(signal, t) : null,
    checkAgain: t('home.share.check'),
  }

  async function draw(): Promise<File | undefined> {
    const header = buttonRef.current?.closest('header')
    const scene = header?.querySelector<SVGSVGElement>('svg[data-sky]')
    const bantay = header?.querySelector<SVGSVGElement>('svg.bantay')
    if (!scene || !bantay) return undefined
    try {
      return await drawTownCard({
        ...card,
        notMap: scene.dataset.flooded ? card.notMap : '',
        scene,
        bantay,
      })
    } catch (err: unknown) {
      // The words still go out without the picture.
      console.warn('[home] could not draw the town card:', err)
      return undefined
    }
  }

  async function share(): Promise<void> {
    setIsDrawing(true)
    const picture = await draw()
    const wind = card.wind ? `${card.wind.title}: ${card.wind.text} ${card.wind.advice}` : ''
    const words = [card.title, card.warning, card.body, wind, card.source, window.location.origin]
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
      className="flex h-11 w-11 items-center justify-center rounded-full border-0 bg-white text-surface-900 large:h-[52px] large:w-[52px]"
    >
      <Share2 size={21} aria-hidden="true" />
    </button>
  )
}
