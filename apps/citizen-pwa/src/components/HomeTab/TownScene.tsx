import type { ReactElement, ReactNode } from 'react'
import { useHomeTown } from '../../hooks/useHomeTown.js'
import { TOWN_VIEWS, type TownView } from './town-views.js'
import type { TownGift } from './daily-questions.js'

// The view from Bantay's hill. The sky follows the clock on ordinary days and
// the status when something is happening, so the screen changes before a word
// is read.

export type Sky = 'morning' | 'day' | 'sunset' | 'night' | 'fog' | 'active' | 'emergency'

export interface Palette {
  sky: string
  glow: string
  orb: string
  cloud: string
  far: string
  sea: string
  wave: string
  hill: string
  hillShade: string
  lamp: string
}

const PALETTES: Record<Sky, Palette> = {
  morning: {
    sky: '#FFD98A',
    glow: '#FFEBC0',
    orb: '#FF9F45',
    cloud: '#FFF7E6',
    far: '#7CC4A4',
    sea: '#2BA6A6',
    wave: '#8FE0D6',
    hill: '#5DB057',
    hillShade: '#479447',
    lamp: '#FFF3B0',
  },
  day: {
    sky: '#5CC8F2',
    glow: '#A6E4FA',
    orb: '#FFD23F',
    cloud: '#FFFFFF',
    far: '#58B58C',
    sea: '#1888B8',
    wave: '#8ADCF5',
    hill: '#58B24E',
    hillShade: '#43953F',
    lamp: '#FFF3B0',
  },
  sunset: {
    sky: '#FF7E5F',
    glow: '#FFB56B',
    orb: '#FFE27A',
    cloud: '#FFD3BA',
    far: '#8E4B7E',
    sea: '#5B3F8C',
    wave: '#F59AA0',
    hill: '#3F7A55',
    hillShade: '#2E6144',
    lamp: '#FFF3B0',
  },
  night: {
    sky: '#14264D',
    glow: '#1F3A6E',
    orb: '#FBF1CF',
    cloud: '#2C4A82',
    far: '#1C3B5E',
    sea: '#0F3355',
    wave: '#3C6F9E',
    hill: '#23573F',
    hillShade: '#194432',
    lamp: '#FFE27A',
  },
  // Bantay cannot see the town, so nobody should read this as fine weather.
  fog: {
    sky: '#8FA3AD',
    glow: '#A9BAC2',
    orb: '#C3D0D6',
    cloud: '#B9C7CE',
    far: '#7B929D',
    sea: '#637D8A',
    wave: '#8AA2AE',
    hill: '#5D7568',
    hillShade: '#4C6257',
    lamp: '#FFF3B0',
  },
  active: {
    sky: '#F59E1B',
    glow: '#FFC65C',
    orb: '#FFE9A8',
    cloud: '#FFDC96',
    far: '#B8692B',
    sea: '#8A4B22',
    wave: '#F0B061',
    hill: '#5F7F3A',
    hillShade: '#4A672B',
    lamp: '#FFF3B0',
  },
  emergency: {
    sky: '#5C0A10',
    glow: '#8A1A1C',
    orb: '#C4452F',
    cloud: '#430609',
    far: '#3D080C',
    sea: '#2E0A0F',
    wave: '#6E2026',
    hill: '#241519',
    hillShade: '#190D10',
    lamp: '#FFE27A',
  },
}

export function skyForHour(hour: number): Sky {
  if (hour >= 5 && hour < 10) return 'morning'
  if (hour >= 10 && hour < 16) return 'day'
  if (hour >= 16 && hour < 19) return 'sunset'
  return 'night'
}

// Landmarks keep their own colours by day and dim with the sky.
const DIMMED: Partial<Record<Sky, string>> = {
  night: 'brightness(.7) saturate(.85)',
  fog: 'brightness(.85) saturate(.35)',
  emergency: 'brightness(.34) saturate(.7)',
}

/** The town's landmark on its own, for headers too small to show the whole hill. */
export function TownLandmark({ sky }: { sky: Sky }) {
  const Landmark = TOWN_VIEWS[useHomeTown() ?? '']?.Landmark
  if (!Landmark) return null
  return (
    <svg
      viewBox="-48 -96 96 96"
      aria-hidden="true"
      className="absolute left-[55%] top-2 -z-10 block h-[62px] w-[62px]"
    >
      <g style={{ filter: DIMMED[sky] }}>
        <Landmark />
      </g>
    </svg>
  )
}

function SeaView({ palette: p, children }: { palette: Palette; children?: ReactNode }) {
  return (
    <g>
      <rect y="182" width="390" height="120" fill={p.sea} />
      <path
        d="M150 194 h26 M250 200 h34 M300 190 h22 M340 206 h28 M170 212 h20"
        stroke={p.wave}
        strokeWidth="3"
        strokeLinecap="round"
      />
      {children}
    </g>
  )
}

/** For the towns away from the coast: fields, and a river running down to the hill. */
function RiverView({ palette: p }: { palette: Palette }) {
  return (
    <g>
      <rect y="182" width="390" height="120" fill={p.far} />
      <path
        d="M236 182 Q222 196 246 206 Q276 220 236 240 H290 Q312 216 276 202 Q250 192 252 182Z"
        fill={p.sea}
      />
    </g>
  )
}

const BRIGHT: readonly Sky[] = ['morning', 'day', 'sunset']

const PLACES: Record<NonNullable<TownView['stands']> | 'hill', string> = {
  hill: 'translate(176 252)',
  horizon: 'translate(172 206) scale(1.9 1.15)',
  island: 'translate(172 194)',
  water: 'translate(172 222)',
}

function Watchtower({ lamp }: { lamp: string }) {
  return (
    <g>
      <path className="tower-beam" d="M70 128 L400 72 L400 150 Z" fill={lamp} opacity=".28" />
      <path d="M50 250 L57 152 H83 L90 250 Z" fill="#0D7377" />
      <path d="M70 152 H83 L90 250 H70 Z" fill="#095457" />
      <path d="M54 200 H86 L87 210 H53 Z" fill="#FFF1D6" />
      <rect x="64" y="166" width="12" height="17" rx="6" fill={lamp} />
      <rect x="64" y="219" width="12" height="31" rx="6" fill="#063C3F" />
      <rect x="48" y="144" width="44" height="9" rx="3" fill="#FFC93C" />
      <rect x="56" y="118" width="28" height="27" rx="3" fill={lamp} />
      <path d="M63 118 v27 M77 118 v27" stroke="#095457" strokeWidth="3" />
      <path d="M46 119 L70 96 L94 119 Z" fill="#E8503A" />
      <circle cx="70" cy="95" r="4" fill="#FFC93C" />
    </g>
  )
}

function House({ x, y, roof, lamp }: { x: number; y: number; roof: string; lamp: string }) {
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      <rect x="3" y="14" width="28" height="20" rx="2" fill="#FFF1D6" />
      <path d="M0 16 L17 0 L34 16 Z" fill={roof} />
      <rect x="8" y="20" width="7" height="7" rx="1.5" fill={lamp} stroke="#C27A33" />
      <rect x="20" y="20" width="7" height="14" rx="1.5" fill="#A0622B" />
    </g>
  )
}

function PalmTree() {
  return (
    <g>
      <path
        d="M128 252 Q134 222 129 196"
        fill="none"
        stroke="#8A5A2B"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M129 197 Q108 184 98 200 Q114 194 129 197 Q112 200 108 216 Q118 202 129 197 Q146 180 160 194 Q144 192 129 197 Q148 198 153 214 Q142 202 129 197 Q126 178 138 172 Q134 186 129 197Z"
        fill="#2F9E5B"
      />
    </g>
  )
}

function Bangka() {
  return (
    <g className="scene-bob">
      <path d="M205 196 L205 168 L228 192 Z" fill="#FFF7E6" />
      <path d="M205 168 L228 192 L205 192 Z" fill="#E8503A" />
      <path d="M186 197 H236 Q230 208 211 208 Q192 208 186 197Z" fill="#FFC93C" />
      <path d="M180 209 H244" stroke="#8A5A2B" strokeWidth="3" strokeLinecap="round" />
    </g>
  )
}

const FLOWERS: readonly [x: number, y: number, color: string][] = [
  [10, 282, '#FF7A9A'],
  [30, 291, '#FFC93C'],
  [118, 291, '#FFFFFF'],
  [134, 281, '#FF7A9A'],
  [204, 288, '#FFC93C'],
]
function Flowers() {
  return (
    <g>
      {FLOWERS.map(([x, y, color]) => (
        <g key={x} transform={`translate(${String(x)} ${String(y)})`}>
          <path d="M0 0 v9" stroke="#1F6B3A" strokeWidth="2.4" strokeLinecap="round" />
          {[0, 72, 144, 216, 288].map((angle) => (
            <circle
              key={angle}
              cy="-4"
              r="3.4"
              fill={color}
              transform={`rotate(${String(angle)})`}
            />
          ))}
          <circle r="2.4" fill="#E8503A" />
        </g>
      ))}
    </g>
  )
}

function NeighborBoat() {
  return (
    <g className="scene-bob" transform="translate(-36 0)">
      <path d="M196 200 V180 L180 198 Z" fill="#6A4FD0" />
      <path d="M178 201 H212 Q208 209 195 209 Q182 209 178 201Z" fill="#FFF1D6" />
    </g>
  )
}

function Carabao() {
  return (
    <g transform="translate(50 262) scale(.95)">
      <path
        d="M52 14 q8 2 6 16"
        fill="none"
        stroke="#4A4F5C"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M20 18 h7 v18 h-7Z M42 18 h7 v18 h-7Z" fill="#4A4F5C" />
      <path d="M14 12 Q34 2 52 10 Q58 22 50 28 H20 Q10 24 14 12Z" fill="#5E6474" />
      <path d="M2 12 Q10 4 18 10 Q20 22 12 28 Q2 28 2 12Z" fill="#6D7486" />
      <path
        d="M4 11 Q-6 8 -4 -3 M15 9 Q24 4 20 -5"
        fill="none"
        stroke="#E9DFC8"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="7" cy="16" r="1.7" fill="#1E1B22" />
      <circle cx="14" cy="16" r="1.7" fill="#1E1B22" />
      <ellipse cx="9" cy="25" rx="5" ry="3" fill="#4A4F5C" />
    </g>
  )
}

function Kite() {
  return (
    <g>
      <path d="M23 226 Q96 214 162 146" fill="none" stroke="#fff" strokeWidth="1.4" />
      <g className="scene-bob">
        <path d="M162 104 L176 122 L162 146 L148 122 Z" fill="#E8503A" />
        <path d="M162 104 L176 122 H148 Z" fill="#FFC93C" />
        <path d="M162 146 q-8 8 0 14 q8 6 0 14" fill="none" stroke="#E8503A" strokeWidth="2.6" />
      </g>
    </g>
  )
}

/** Things the town gains for good as daily questions are answered. */
const GIFT_ART: Record<TownGift, () => ReactElement> = {
  flowers: Flowers,
  boat: NeighborBoat,
  carabao: Carabao,
  kite: Kite,
}

/** What lies between the sky and the hill. A town nobody has picked yet gets a plain sea. */
function Distance({ sky, hasLandmark }: { sky: Sky; hasLandmark: boolean }) {
  const p = PALETTES[sky]
  const view = TOWN_VIEWS[useHomeTown() ?? '']
  if (!view) {
    return (
      <SeaView palette={p}>
        <Bangka />
      </SeaView>
    )
  }
  const landmark = hasLandmark && view.stands ? <PlacedLandmark view={view} sky={sky} /> : null
  return (
    <>
      {view.isInland ? <RiverView palette={p} /> : <SeaView palette={p} />}
      {view.stands === 'horizon' ? landmark : null}
      <view.Backdrop palette={p} hasPeople={hasLandmark && BRIGHT.includes(sky)} />
      {view.stands === 'horizon' ? null : landmark}
    </>
  )
}

/** The landmark, unless it is out in the distance or the header is too small for it. */
function OnTheHill({ sky, hasLandmark }: { sky: Sky; hasLandmark: boolean }) {
  const view = TOWN_VIEWS[useHomeTown() ?? '']
  if (!view || !hasLandmark || view.stands === 'horizon') return <PalmTree />
  // A palm here would stand right in front of a boat or an island.
  return view.stands ? null : <PlacedLandmark view={view} sky={sky} />
}

function PlacedLandmark({ view, sky }: { view: TownView; sky: Sky }) {
  return (
    <g transform={PLACES[view.stands ?? 'hill']}>
      <g style={{ filter: DIMMED[sky] }}>
        <view.Landmark />
      </g>
    </g>
  )
}

export function TownScene({
  sky,
  gifts,
  hasLandmark = true,
}: {
  sky: Sky
  gifts: readonly TownGift[]
  hasLandmark?: boolean
}) {
  const p = PALETTES[sky]
  return (
    <svg
      viewBox="0 0 390 300"
      aria-hidden="true"
      data-sky={sky}
      className="absolute bottom-0 left-0 w-full overflow-visible"
    >
      <rect y="-600" width="390" height="900" fill={p.sky} />
      <circle cx="190" cy="148" r="84" fill={p.glow} opacity=".55" />
      <circle cx="190" cy="148" r="56" fill={p.glow} />
      <circle cx="190" cy="148" r="32" fill={p.orb} />
      {sky === 'night' ? (
        <g fill="#FBF1CF">
          {[
            [30, 60],
            [120, 30],
            [176, 92],
            [226, 40],
            [356, 60],
            [20, 130],
            [150, 140],
          ].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="1.8" />
          ))}
        </g>
      ) : null}
      <g fill={p.cloud} className="scene-drift">
        <path d="M118 128 q4 -16 20 -12 q10 -14 24 -2 q18 -2 16 14 Z" />
      </g>
      <path d="M0 184 L52 140 L96 176 L150 132 L214 184 L262 156 L310 184 Z" fill={p.far} />
      <Distance sky={sky} hasLandmark={hasLandmark} />
      <path d="M0 232 Q70 206 150 226 Q250 250 390 214 V300 H0 Z" fill={p.hill} />
      <path d="M0 268 Q120 240 240 262 Q320 274 390 256 V300 H0 Z" fill={p.hillShade} />
      <OnTheHill sky={sky} hasLandmark={hasLandmark} />
      <Watchtower lamp={p.lamp} />
      <House x={6} y={226} roof="#F2793D" lamp={p.lamp} />
      <House x={94} y={236} roof="#2F7DE1" lamp={p.lamp} />
      {gifts.map((gift) => {
        const Gift = GIFT_ART[gift]
        return <Gift key={gift} />
      })}
    </svg>
  )
}
