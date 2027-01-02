import { useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Bell, CloudOff } from 'lucide-react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { kmBetween } from '@bantayog/shared-validators'
import { MAP_TILES } from '@bantayog/shared-ui/map-tiles'
import { Button, Notice } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { inHand, isWorking } from '../data/job'
import {
  EVERY_TOWN,
  roadWords,
  useClosedRoads,
  useRoadsOnTheWay,
  type RoadInTown,
} from '../hooks/useClosedRoads'
import { useMyPlace, type Place } from '../hooks/useMyPlace'
import { useNow } from '../hooks/useNow'
import { usePublicFeed, type PublicFeedItem } from '../hooks/usePublicFeed'
import { useTownHelp } from '../hooks/useTownHelp'
import { useTownNow } from '../hooks/useTownNow'
import { t } from '../lib/language'
import { townName } from '../lib/towns'
import { ago, distance, placeName, typeName } from '../lib/words'
import { Frame } from './Frame'
import { TownHelp } from './TownHelp'
import styles from './Page.module.css'

const PROVINCE: L.LatLngTuple = [14.1131, 122.9553]
const OVER = ['resolved', 'closed', 'rejected', 'cancelled']

interface Pin extends Place {
  name: string
  kind: 'me' | 'job' | 'shelter' | 'road' | 'other'
}

/**
 * Near the way to the job, and apart from those the rest: of the whole province while they
 * have a job, because "look for another road" leads through the towns between.
 */
function useRoadsAround(townId = ''): { near: RoadInTown[]; others: RoadInTown[] } {
  const { open } = useJobs()
  const job = inHand(open)
  const near = useRoadsOnTheWay(job)
  const all = useClosedRoads(job ? EVERY_TOWN : townId)
  return useMemo(() => {
    const isNear = new Set(near.map(({ id }) => id))
    return { near, others: all.filter(({ id }) => !isNear.has(id)) }
  }, [near, all])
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
  const roads = useRoadsAround(townId)
  const now = useNow()
  const helpAt = useRef<HTMLDivElement>(null)
  const roadsAt = useRef<HTMLDivElement>(null)
  const { hash } = useLocation()
  // Again when the list is there: before that the page is too short to go so far.
  useEffect(() => {
    if (hash === '#help') helpAt.current?.scrollIntoView()
    if (hash === '#roads') roadsAt.current?.scrollIntoView()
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
      ...[...roads.near, ...roads.others].map((road) => ({
        ...{ ...road.location, name: roadWords(road, now), kind: 'road' as const },
      })),
    ],
    [here, open, seen, shelters, roads, now],
  )

  return (
    <Frame>
      <h1>{t('Around me')}</h1>
      <PinMap pins={pins} />
      <Button start icon={Bell} onClick={() => void navigate('/alerts')}>
        {t('Official warnings')}
      </Button>
      <div ref={roadsAt} className={styles.part}>
        <ClosedRoads {...roads} now={now} />
      </div>
      <div ref={helpAt} className={styles.part}>
        <TownHelp townId={townId} help={help} here={here} />
      </div>
      <Confirmed feed={feed} seen={seen} />
    </Frame>
  )
}

/** Nothing is said when none is marked: that is not the same as "every road is open". */
function ClosedRoads({ near, others, now }: ReturnType<typeof useRoadsAround> & { now: number }) {
  if (near.length + others.length === 0) return null
  return (
    <>
      <h2>{t('Closed roads')}</h2>
      <p className={styles.text}>{t('Other roads may be closed too.')}</p>
      {near.length > 0 && <h3>{t('Near your way')}</h3>}
      <RoadList roads={near} now={now} />
      {near.length > 0 && others.length > 0 && <h3>{t('Farther away')}</h3>}
      <RoadList roads={others} now={now} />
    </>
  )
}

function RoadList({ roads, now }: { roads: RoadInTown[]; now: number }) {
  return (
    <ul className={styles.list}>
      {roads.map((road) => (
        <li key={road.id} className={styles.item}>
          <strong>{roadWords(road, now)}</strong>
          <span className={styles.towns}>{townName(road.townId)}</span>
          {road.note && <span className={styles.text}>{road.note}</span>}
          <span className={styles.soft}>
            {t('The office said so {ago}', { ago: ago(road.updatedAt, now) })}
          </span>
        </li>
      ))}
    </ul>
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
const COLORS: Record<Exclude<Pin['kind'], 'road'>, string> = {
  me: '#2f6db3',
  job: '#1f7a55',
  shelter: '#4a4f57',
  other: '#a8701a',
}

/** The sign that everybody knows, so its shape says it too. */
const ROAD_SIGN = L.divIcon({
  ...{ className: '', iconSize: [28, 28], iconAnchor: [14, 14] },
  html: '<svg viewBox="0 0 28 28" width="28" height="28"><circle cx="14" cy="14" r="12" fill="#fff" stroke="#a3342a" stroke-width="4"/><path d="M6 14h16" stroke="#a3342a" stroke-width="4"/></svg>',
})

const markOf = ({ lat, lng, kind }: Pin): L.Layer =>
  kind === 'road'
    ? L.marker([lat, lng], { icon: ROAD_SIGN })
    : L.circleMarker([lat, lng], {
        ...{ radius: 11, weight: 3, color: '#ffffff', fillOpacity: 1, fillColor: COLORS[kind] },
      })

/** With a job, from them to there. A closed road at the other end must not make it small. */
function inFirstView(pins: Pin[]): Pin[] {
  if (!pins.some(({ kind }) => kind === 'job')) return pins
  return pins.filter(({ kind }) => kind === 'me' || kind === 'job')
}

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
    for (const pin of pins) {
      markOf(pin)
        .bindTooltip(pin.name, {
          permanent: pin.kind === 'me' || pin.kind === 'job',
          direction: 'top',
        })
        .addTo(layer.current ?? L.layerGroup())
    }
    // Their own view stays, once they moved it.
    if (pins.length === 0 || wasMoved.current) return
    map.current?.fitBounds(L.latLngBounds(inFirstView(pins).map(({ lat, lng }) => [lat, lng])), {
      // The names stand wide above the points.
      ...{ padding: [72, 48], maxZoom: 14, animate: false },
    })
    wasMoved.current = false
  }, [pins])

  return <div ref={box} className={styles.map} role="application" aria-label={t('Map')} />
}
