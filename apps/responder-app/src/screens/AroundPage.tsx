import { useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Bell, CloudOff } from 'lucide-react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { kmBetween } from '@bantayog/shared-validators'
import { MAP_TILES } from '@bantayog/shared-ui/map-tiles'
import { Button, Notice } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { isWorking } from '../data/job'
import { useMyPlace, type Place } from '../hooks/useMyPlace'
import { useNow } from '../hooks/useNow'
import { usePublicFeed, type PublicFeedItem } from '../hooks/usePublicFeed'
import { useTownHelp } from '../hooks/useTownHelp'
import { useTownNow } from '../hooks/useTownNow'
import { t } from '../lib/language'
import { ago, distance, placeName, typeName } from '../lib/words'
import { Frame } from './Frame'
import { TownHelp } from './TownHelp'
import styles from './Page.module.css'

const PROVINCE: L.LatLngTuple = [14.1131, 122.9553]
const OVER = ['resolved', 'closed', 'rejected', 'cancelled']

interface Pin extends Place {
  name: string
  kind: 'me' | 'job' | 'shelter' | 'other'
}

/** What the province already made public, nearest first, and my own job. */
export function AroundPage() {
  const navigate = useNavigate()
  const feed = usePublicFeed()
  const { items } = feed
  const { open } = useJobs()
  const townId = useTownNow()
  const help = useTownHelp(townId)
  const { shelters } = help
  const helpAt = useRef<HTMLDivElement>(null)
  const { hash } = useLocation()
  // Again when the list is there: before that the page is too short to go so far.
  useEffect(() => {
    if (hash === '#help') helpAt.current?.scrollIntoView()
  }, [hash, help.isKnown])
  const here = useMyPlace()

  const seen = useMemo<Seen[]>(() => {
    const far = (item: PublicFeedItem) =>
      here && item.publicLocation ? kmBetween(here, item.publicLocation) : null
    return items
      .filter(({ status }) => !OVER.includes(status))
      .map((item) => ({ ...item, km: far(item) }))
      .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity))
  }, [items, here])

  const pins = useMemo<Pin[]>(
    () => [
      ...(here ? [{ ...here, name: t('You'), kind: 'me' as const }] : []),
      ...open.flatMap(({ location, type, now: stage }) => {
        // Not theirs before they said yes, and not after they said no.
        if (stage !== 'asked' && !isWorking(stage)) return []
        const words = stage === 'asked' ? 'Another call: {what}' : 'Your job: {what}'
        const name = t(words, { what: typeName(type) })
        return location ? [{ ...location, name, kind: 'job' as const }] : []
      }),
      ...seen.flatMap(({ publicLocation, reportType }) =>
        publicLocation
          ? [{ ...publicLocation, name: typeName(reportType), kind: 'other' as const }]
          : [],
      ),
      ...shelters.flatMap(({ location, name, state }) =>
        location && state === 'open' ? [{ ...location, name, kind: 'shelter' as const }] : [],
      ),
    ],
    [here, open, seen, shelters],
  )

  return (
    <Frame>
      <h1>{t('Around me')}</h1>
      <PinMap pins={pins} />
      <Button start icon={Bell} onClick={() => void navigate('/alerts')}>
        {t('Official warnings')}
      </Button>
      <div ref={helpAt} className={styles.part}>
        <TownHelp townId={townId} help={help} here={here} />
      </div>
      <Confirmed feed={feed} seen={seen} />
    </Frame>
  )
}

type Seen = PublicFeedItem & { km: number | null }

/** Without a line: what this phone kept, and that nothing in the list is no gap in it. */
function Before({ savedAt, hadNone, now }: { savedAt: number; hadNone: boolean; now: number }) {
  return (
    <>
      <p className={styles.soft}>
        {t('Saved {ago}. There may be newer ones.', { ago: ago(savedAt, now) })}
      </p>
      {hadNone && <p className={styles.text}>{t('None were confirmed then.')}</p>}
    </>
  )
}

/** What the office said before, when there is no line now. Nothing heard is not "none". */
function Confirmed({ feed, seen }: { feed: ReturnType<typeof usePublicFeed>; seen: Seen[] }) {
  const { error, loading, savedAt, isUnknown } = feed
  const now = useNow()
  return (
    <>
      <h2>{t('Confirmed emergencies')}</h2>
      {savedAt !== null && <Before savedAt={savedAt} hadNone={seen.length === 0} now={now} />}
      {error !== null && (
        <Notice tone="warn" icon={CloudOff} role="alert">
          {t('These could not be loaded.')}
        </Notice>
      )}
      {isUnknown && error === null && (
        <p className={styles.text}>{t('Not loaded yet. Call the office.')}</p>
      )}
      {seen.length === 0 && !isUnknown && savedAt === null && (
        <p className={styles.text}>
          {loading
            ? t('Loading…')
            : t(
                'The office has confirmed none in public. That does not mean that nothing is happening.',
              )}
        </p>
      )}
      <ul className={styles.list}>
        {seen.map(({ id, reportType, barangayId, municipalityLabel, km, submittedAtMillis }) => (
          <li key={id} className={styles.item}>
            <strong>{typeName(reportType)}</strong>
            <span className={styles.text}>
              {placeName({
                barangay: /^unknown$/i.test(barangayId) ? '' : barangayId,
                town: municipalityLabel,
              })}
            </span>
            <span className={styles.soft}>
              {km !== null && `${t('{distance} from you', { distance: distance(km) })}. `}
              {ago(submittedAtMillis, now)}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The job is where to go, so it has the color of the next step. */
const COLORS = { me: '#2f6db3', job: '#1f7a55', shelter: '#4a4f57', other: '#a8701a' }

function PinMap({ pins }: { pins: Pin[] }) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map>(undefined)
  const layer = useRef<L.LayerGroup>(undefined)
  const wasMoved = useRef(false)

  useEffect(() => {
    if (!box.current) return
    const made = L.map(box.current, { center: PROVINCE, zoom: 11 })
    L.tileLayer(MAP_TILES.url, {
      ...MAP_TILES,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(made)
    made.on('dragstart zoomstart', () => {
      wasMoved.current = true
    })
    layer.current = L.layerGroup().addTo(made)
    map.current = made
    return () => {
      made.remove()
      map.current = undefined
      wasMoved.current = false
    }
  }, [])

  useEffect(() => {
    layer.current?.clearLayers()
    for (const { lat, lng, name, kind } of pins) {
      const style = { radius: 11, weight: 3, color: '#ffffff', fillOpacity: 1 }
      L.circleMarker([lat, lng], { ...style, fillColor: COLORS[kind] })
        .bindTooltip(name, { permanent: kind !== 'other', direction: 'top' })
        .addTo(layer.current ?? L.layerGroup())
    }
    // Their own view stays, once they moved it.
    if (pins.length === 0 || wasMoved.current) return
    map.current?.fitBounds(L.latLngBounds(pins.map(({ lat, lng }) => [lat, lng])), {
      ...{ padding: [40, 40], maxZoom: 14, animate: false },
    })
    wasMoved.current = false
  }, [pins])

  return <div ref={box} className={styles.map} role="application" aria-label={t('Map')} />
}
