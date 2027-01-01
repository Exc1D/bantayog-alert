import type { ReactElement, ReactNode } from 'react'
import { useHomeTown } from '../../hooks/useHomeTown.js'
import { TOWN_VIEWS, type TownView } from '@bantayog/shared-ui/town-views'
import type { TownGift } from './daily-questions.js'
import {
  DIMMED,
  levelOfSky,
  PALETTES,
  stormSky,
  type Palette,
  type SignalLevel,
  type Sky,
} from '@bantayog/shared-ui/sky'
import {
  PowerPole,
  StormFront,
  StormGround,
  StormHouse,
  StormPalm,
  StormSea,
  StormSky,
  StormSpray,
  stormFor,
  type Storm,
} from './storm-art.js'

// The view from Bantay's hill. The sky follows the clock on ordinary days and
// the status when something is happening, so the screen changes before a word
// is read.

/** The town's landmark on its own, for headers too small to show the whole hill. */
export function TownLandmark({ sky, isSmall = false }: { sky: Sky; isSmall?: boolean }) {
  const view = TOWN_VIEWS[useHomeTown() ?? '']
  if (!view) return null
  const Landmark = (levelOfSky(sky) ? view.InStorm : undefined) ?? view.Landmark
  return (
    <svg
      viewBox="-48 -96 96 96"
      aria-hidden="true"
      className={
        isSmall
          ? '-z-10 ml-auto block h-14 w-14 shrink-0 overflow-visible large:hidden'
          : 'absolute left-[52%] top-2 -z-10 block h-[72px] w-[72px] overflow-visible'
      }
    >
      <ellipse cy="20" rx="78" ry="26" fill={PALETTES[sky].hill} />
      <g style={{ filter: DIMMED[sky] }}>
        <Landmark />
      </g>
    </svg>
  )
}

function SeaView({
  palette: p,
  storm,
  isPierSea = false,
  children,
}: {
  palette: Palette
  storm?: Storm | undefined
  /** No ripples where they would show through the pier's rail. */
  isPierSea?: boolean
  children?: ReactNode
}) {
  if (storm) {
    return (
      <g>
        <rect y="182" width="390" height="120" fill={p.sea} />
        <StormSea storm={storm} palette={p} />
      </g>
    )
  }
  return (
    <g>
      <rect y="182" width="390" height="120" fill={p.sea} />
      <path
        d={
          isPierSea
            ? 'M262 194 h22 M300 190 h22 M340 200 h28'
            : 'M150 194 h26 M250 200 h34 M300 190 h22 M340 206 h28 M170 212 h20'
        }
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

const LAMPS_ON: readonly Sky[] = ['sunset', 'night', 'emergency']
const BRIGHT: readonly Sky[] = ['morning', 'day', 'sunset']

// Left of Bantay and as tall as the space under the speech bubble allows.
const PLACES: Record<NonNullable<TownView['stands']> | 'hill', string> = {
  hill: 'translate(84 278) scale(1.8)',
  horizon: 'translate(118 212) scale(2.3 1.25)',
  water: 'translate(98 238) scale(1.55)',
  pier: 'translate(121 238) scale(2.4)',
}

/** Leaves room for what the wind does to the houses and palms. */
const BESIDE_STORM = 'translate(64 278) scale(1.42)'

function Watchtower({ lamp }: { lamp: string }) {
  return (
    <g>
      {/* Fades out before Bantay, and passes under the sun or moon. */}
      <linearGradient id="tower-beam">
        <stop stopColor={lamp} stopOpacity=".5" />
        <stop offset="1" stopColor={lamp} stopOpacity="0" />
      </linearGradient>
      <path d="M78 132 L236 184 V238 Z" fill="url(#tower-beam)" />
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
  // The bobbing would undo a transform on its own element.
  const hasShore = Boolean(TOWN_VIEWS[useHomeTown() ?? '']?.Shore)
  return (
    <g transform={hasShore ? 'translate(-108 42)' : undefined}>
      <g className="scene-bob">
        <path d="M196 200 V180 L180 198 Z" fill="#6A4FD0" />
        <path d="M178 201 H212 Q208 209 195 209 Q182 209 178 201Z" fill="#FFF1D6" />
      </g>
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

interface LayerProps {
  sky: Sky
  storm: Storm | undefined
  hasLandmark: boolean
}

function FarPeaks({ color }: { color: string }) {
  return <path d="M0 184 L52 140 L96 176 L150 132 L214 184 L262 156 L310 184 Z" fill={color} />
}

function Water({
  view,
  palette,
  storm,
}: {
  view: TownView
  palette: Palette
  storm: Storm | undefined
}) {
  if (view.isInland) return <RiverView palette={palette} />
  return <SeaView palette={palette} storm={storm} isPierSea={view.stands === 'pier'} />
}

/** What lies between the sky and the hill. A town nobody has picked yet gets a plain sea. */
function Distance({ sky, storm, hasLandmark }: LayerProps) {
  const p = PALETTES[sky]
  const view = useTownView(storm)
  if (!view) {
    return (
      <>
        <FarPeaks color={p.far} />
        <SeaView palette={p} storm={storm}>
          <Bangka />
        </SeaView>
      </>
    )
  }
  const landmark = hasLandmark && view.stands ? <PlacedLandmark view={view} sky={sky} /> : null
  return (
    <>
      {view.Shore ? null : <FarPeaks color={p.far} />}
      <Water view={view} palette={p} storm={storm} />
      {view.stands === 'horizon' ? landmark : null}
      <view.Backdrop
        palette={p}
        hasPeople={hasLandmark && BRIGHT.includes(sky)}
        isStorm={storm !== undefined}
      />
      {view.stands === 'horizon' ? null : landmark}
    </>
  )
}

/** The home town's view while a wind signal is up: boats ashore, and roofs off when the wind can do that. */
function useTownView(storm: Storm | undefined): TownView | undefined {
  const view = TOWN_VIEWS[useHomeTown() ?? '']
  if (!storm || !view) return view
  // Both houses have lost their roofs: No. 4 and 5, where the picture shows damage.
  const isBroken = Math.min(...storm.houses) >= 2
  const Landmark = isBroken ? (view.Damaged ?? view.InStorm) : view.InStorm
  if (!Landmark) return view
  if (!view.InStorm) return { ...view, Landmark }
  const { stands: _afloat, ...ashore } = view
  return { ...ashore, Landmark }
}

/** The town's landmark, or the watchtower where there is none or no room for one. */
function OnTheHill({ sky, storm, hasLandmark }: LayerProps) {
  const view = useTownView(storm)
  if (!view) {
    return (
      <>
        {storm ? null : <PalmTree />}
        <Watchtower lamp={PALETTES[sky].lamp} />
      </>
    )
  }
  if (storm && view.isPackedInStorm) return hasLandmark ? <StormGrove storm={storm} /> : null
  return hasLandmark && !view.stands ? <PlacedLandmark view={view} sky={sky} /> : null
}

// A small phone leaves half the height: the wide ones give up height before width.
const SMALL_PHONE: Record<NonNullable<TownView['stands']> | 'hill', string> = {
  hill: 'short:scale-[.66]',
  horizon: 'short:translate-y-[10px] short:scale-x-[.56] short:scale-y-[.46]',
  water: 'short:-translate-y-[14px] short:scale-x-[.62] short:scale-y-[.44]',
  pier: 'short:scale-x-[.8] short:scale-y-[.62]',
}

/** Palms in place of a landmark that would not be out in this wind. */
function StormGrove({ storm }: { storm: Storm }) {
  return (
    <g>
      <g transform="translate(66 250) scale(1.05)">
        <StormPalm storm={storm} />
      </g>
      <g transform="translate(16 264) scale(1.2)">
        <StormPalm storm={storm} />
      </g>
    </g>
  )
}

function PlacedLandmark({ view, sky }: { view: TownView; sky: Sky }) {
  return (
    <g transform={!view.stands && levelOfSky(sky) ? BESIDE_STORM : PLACES[view.stands ?? 'hill']}>
      <g className={SMALL_PHONE[view.stands ?? 'hill']}>
        <g style={{ filter: DIMMED[sky] }}>
          <view.Landmark />
        </g>
        {view.Lights && LAMPS_ON.includes(sky) ? <view.Lights /> : null}
      </g>
    </g>
  )
}

/** The two houses on the hill. In a storm they are nearer, with a palm and a power pole. */
function Houses({ sky, storm }: { sky: Sky; storm: Storm | undefined }) {
  const { lamp } = PALETTES[sky]
  if (!storm) {
    return (
      <g style={{ filter: DIMMED[sky] }}>
        <House x={160} y={238} roof="#2F7DE1" lamp={lamp} />
        <House x={198} y={236} roof="#F2793D" lamp={lamp} />
      </g>
    )
  }
  const [first, second] = storm.houses
  return (
    <g style={{ filter: DIMMED[sky] }}>
      <g transform="translate(185 264) scale(1.08)">
        <PowerPole storm={storm} />
      </g>
      <g transform="translate(124 264) scale(1.1)">
        <StormPalm storm={storm} />
      </g>
      <g transform="scale(1.35)">
        <StormHouse x={101} y={169} roof="#2F7DE1" lamp={lamp} damage={first} />
        <StormHouse x={138} y={167} roof="#F2793D" lamp={lamp} damage={second} />
      </g>
      <g transform="translate(128 288) scale(1.2)">
        <StormGround storm={storm} />
      </g>
    </g>
  )
}

/** What Bantay stands on: his hill with two houses, or the town's own shore. */
function Ground({ sky, storm, hasLandmark }: LayerProps) {
  const p = PALETTES[sky]
  const Shore = TOWN_VIEWS[useHomeTown() ?? '']?.Shore
  if (Shore && hasLandmark) {
    return (
      <g style={{ filter: DIMMED[sky] }}>
        <Shore palette={p} />
        {storm ? (
          <>
            {storm.level >= 3 ? <StormSpray storm={storm} /> : null}
            <g transform="translate(20 296) scale(.92)">
              <StormPalm storm={storm} />
            </g>
          </>
        ) : null}
      </g>
    )
  }
  return (
    <>
      <path d="M0 232 Q70 206 150 226 Q250 250 390 214 V300 H0 Z" fill={p.hill} />
      <path d="M0 268 Q120 240 240 262 Q320 274 390 256 V300 H0 Z" fill={p.hillShade} />
      <Houses sky={sky} storm={storm} />
    </>
  )
}

function FloodWater() {
  return (
    <g>
      <path
        d="M-20 262 q24 -9 48 0 t48 0 t48 0 t48 0 t48 0 t48 0 t48 0 t48 0 t48 0 V300 H-20Z"
        fill="#2476D8"
        opacity=".9"
      />
      <path
        d="M20 278 q12 -6 24 0 t24 0 M150 284 q12 -6 24 0 t24 0 M290 276 q12 -6 24 0 t24 0"
        fill="none"
        stroke="#A9D6FF"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </g>
  )
}

const STARS: readonly [x: number, y: number][] = [
  [30, 60],
  [120, 30],
  [176, 92],
  [226, 40],
  [356, 60],
  [20, 130],
  [150, 140],
]

/** With big letters the words above the hill get very long. White buttons need the sky behind them. */
const FAR_UP = 6000

function CalmSky({ sky }: { sky: Sky }) {
  const p = PALETTES[sky]
  return (
    <>
      <rect y={-FAR_UP} width="390" height={FAR_UP + 300} fill={p.sky} />
      <circle cx="190" cy="148" r="84" fill={p.glow} opacity=".55" />
      <circle cx="190" cy="148" r="56" fill={p.glow} />
      <circle cx="190" cy="148" r="32" fill={p.orb} />
      {sky === 'night' ? (
        <g fill="#FBF1CF">
          {STARS.map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="1.8" />
          ))}
        </g>
      ) : null}
      <g fill={p.cloud} className="scene-drift">
        <path d="M118 128 q4 -16 20 -12 q10 -14 24 -2 q18 -2 16 14 Z" />
      </g>
    </>
  )
}

function StormSkyAbove({ level }: { level: SignalLevel }) {
  const palette = PALETTES[stormSky(level)]
  return (
    <>
      <rect y={-FAR_UP} width="390" height={FAR_UP + 300} fill={palette.cloud} />
      <StormSky level={level} palette={palette} />
    </>
  )
}

export function TownScene({
  sky,
  gifts,
  hasLandmark = true,
  isFlooded = false,
  showsDamage = false,
}: {
  sky: Sky
  gifts: readonly TownGift[]
  hasLandmark?: boolean
  /** Staff have confirmed a flood in town: the picture shows it too. */
  isFlooded?: boolean
  /** Only where words beside the picture say that this is what the wind can do. */
  showsDamage?: boolean
}) {
  const storm = stormFor(sky, showsDamage)
  const layer = { sky, storm, hasLandmark }
  return (
    <svg
      viewBox="0 0 390 300"
      aria-hidden="true"
      data-sky={sky}
      data-flooded={isFlooded || undefined}
      className="absolute bottom-0 left-0 w-full overflow-visible"
    >
      {storm ? <StormSkyAbove level={storm.level} /> : <CalmSky sky={sky} />}
      <Distance {...layer} />
      <Ground {...layer} />
      <OnTheHill {...layer} />
      {isFlooded ? <FloodWater /> : null}
      {storm ? <StormFront storm={storm} /> : null}
      {gifts.map((gift) => {
        const Gift = GIFT_ART[gift]
        return <Gift key={gift} />
      })}
    </svg>
  )
}
