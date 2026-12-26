import type { SignalLevel } from '../../lib/wind-signal.js'
import type { Palette } from './TownScene.js'

// What the wind of each PAGASA signal does, drawn from the Beaufort forces the
// signals stand for: 1 is force 6 to 7 (whole trees sway), 2 is force 8 to 9
// (branches break, roofs start to go), 3 is force 10 to 11 (trees and roofs
// come down), 4 and 5 are force 12. The wind blows from the left, and Bantay
// faces it. Nothing here moves: this picture is only drawn in danger.

interface Storm {
  /** How far a palm leans, and how far its leaves stream: 0 is still, 1 is flat. */
  lean: number
  /** Drops of rain, how long they are, and their slant in degrees. */
  rain: readonly [count: number, length: number, slant: number]
  waves: number
  leaves: number
  /** Roof sheets in the air. */
  sheets: number
  /** Damage to the two houses, from 0 to 4. */
  houses: readonly [number, number]
  palms: readonly ['up' | 'snapped' | 'down', 'up' | 'snapped' | 'down']
}

export const STORMS: Record<SignalLevel, Storm> = {
  1: {
    lean: 0.22,
    rain: [80, 10, 18],
    waves: 4,
    leaves: 3,
    sheets: 0,
    houses: [0, 0],
    palms: ['up', 'up'],
  },
  2: {
    lean: 0.5,
    rain: [105, 14, 34],
    waves: 7,
    leaves: 7,
    sheets: 0,
    houses: [0, 1],
    palms: ['up', 'up'],
  },
  3: {
    lean: 0.78,
    rain: [130, 19, 50],
    waves: 11,
    leaves: 9,
    sheets: 1,
    houses: [1, 2],
    palms: ['up', 'snapped'],
  },
  4: {
    lean: 0.95,
    rain: [150, 25, 62],
    waves: 15,
    leaves: 10,
    sheets: 2,
    houses: [2, 3],
    palms: ['snapped', 'down'],
  },
  5: {
    lean: 1,
    rain: [170, 32, 71],
    waves: 19,
    leaves: 10,
    sheets: 3,
    houses: [4, 4],
    palms: ['snapped', 'down'],
  },
}

const TRUNK = '#94683F'
const LEAF = '#3C9460'
const LEAF_DARK = '#2A7249'
const FRONDS = [-172, -146, -116, -88, -60, -34, -8, 24]

const n = (value: number) => String(Math.round(value * 10) / 10)

/** Low, heavy cloud, and the signal's own colour in what light is left. */
export function StormSky({ level, palette: p }: { level: SignalLevel; palette: Palette }) {
  const drop = (level - 1) * 5
  return (
    <g>
      <rect y="60" width="390" height="130" fill={p.sky} />
      <ellipse cx="190" cy="186" rx="250" ry="62" fill={p.glow} opacity=".35" />
      <ellipse cx="190" cy="186" rx="190" ry="38" fill={p.glow} opacity=".75" />
      <path
        d="M-10 40 H400 V122 q-14 18 -36 8 q-18 20 -46 4 q-20 18 -48 2 q-22 20 -52 2 q-24 16 -46 -2 q-26 20 -52 2 q-24 14 -44 -4 q-26 16 -46 -2 q-18 10 -40 -8Z"
        transform={`translate(0 ${String(drop)})`}
        fill={p.orb}
      />
      <path
        d="M-10 0 H400 V96 q-20 20 -48 6 q-24 20 -54 2 q-22 18 -50 2 q-26 22 -58 0 q-24 18 -52 2 q-28 18 -56 -2 q-26 16 -50 -4 q-18 8 -32 -6Z"
        transform={`translate(0 ${String(drop)})`}
        fill={p.cloud}
      />
    </g>
  )
}

/** Rows of breaking waves with white caps, higher with every signal. */
export function StormSea({ level, palette: p }: { level: SignalLevel; palette: Palette }) {
  const height = STORMS[level].waves
  const rows = [
    { y: 194, width: 48, shift: 0, size: height * 0.6, light: 0.26 },
    { y: 216, width: 74, shift: -30, size: height, light: 0.12 },
  ]
  return (
    <g>
      {rows.map(({ y, width: w, shift, size: s, light }) => {
        const starts = Array.from({ length: Math.ceil(430 / w) }, (_, index) => shift + index * w)
        // Each wave climbs slowly, then curls over away from the wind.
        const body = starts
          .map(
            (x) => `Q${n(x + w * 0.5)} ${n(y)} ${n(x + w * 0.74)} ${n(y - s)} T${n(x + w)} ${n(y)}`,
          )
          .join(' ')
        const caps = starts
          .map(
            (x) =>
              `M${n(x + w * 0.52)} ${n(y - s * 0.36)} Q${n(x + w * 0.66)} ${n(y - s * 1.35)} ${n(x + w * 0.86)} ${n(y - s * 1.05)} Q${n(x + w * 1.02)} ${n(y - s * 0.8)} ${n(x + w * 0.96)} ${n(y - s * 0.2)} Q${n(x + w * 0.84)} ${n(y - s * 0.75)} ${n(x + w * 0.52)} ${n(y - s * 0.36)}Z`,
          )
          .join(' ')
        const water = `M${n(shift)} ${n(y)} ${body} V300 H${n(shift)}Z`
        return (
          <g key={y}>
            <path d={water} fill={p.sea} />
            <path d={water} fill={p.wave} opacity={light} />
            <path d={caps} fill={p.wave} opacity=".9" />
          </g>
        )
      })}
    </g>
  )
}

function Crown({ lean, isTorn = false }: { lean: number; isTorn?: boolean }) {
  const fronds = isTorn ? FRONDS.filter((_, index) => index % 2 === 0) : FRONDS
  return (
    <g>
      {fronds.map((still, index) => {
        // Still leaves spread all around; blown ones all stream away from the wind.
        const blown = -26 + (index / fronds.length) * 58
        const angle = still + (blown - still) * lean
        return (
          <path
            key={still}
            d="M0 0 Q14 -11 36 1 Q15 1 0 4Z"
            fill={index % 2 ? LEAF : LEAF_DARK}
            transform={`rotate(${n(angle)}) scale(${n(1 + lean * 0.2)} 1)`}
          />
        )
      })}
    </g>
  )
}

/** A coconut palm, 88 tall, that bends, breaks or lies on the ground. */
export function StormPalm({ level, state }: { level: SignalLevel; state: Storm['palms'][number] }) {
  const { lean } = STORMS[level]
  if (state === 'down') {
    return (
      <g>
        <path d="M-14 3 q2 -13 10 -9 q8 -6 8 9Z" fill="#4A3524" />
        <path d="M-2 -3 Q24 -8 54 2" fill="none" stroke={TRUNK} strokeWidth="6.5" />
        <g transform="translate(54 2) rotate(8)">
          <Crown lean={0.9} isTorn />
        </g>
      </g>
    )
  }
  if (state === 'snapped') {
    return (
      <g>
        <path d="M-3 4 Q-4 -32 1 -64 l3 7 3 -12 2 10 Q3 -30 4 4Z" fill={TRUNK} />
        <path d="M7 -60 Q20 -66 34 -48" fill="none" stroke={TRUNK} strokeWidth="5.5" />
        <g transform="translate(34 -48) rotate(38)">
          <Crown lean={0.8} isTorn />
        </g>
      </g>
    )
  }
  const tipX = 62 * lean
  const tipY = -Math.sqrt(88 * 88 - tipX * tipX)
  return (
    <g>
      <path
        d={`M0 4 Q0 ${n(tipY * 0.62)} ${n(tipX)} ${n(tipY)}`}
        fill="none"
        stroke={TRUNK}
        strokeWidth="6"
        strokeLinecap="round"
      />
      <g transform={`translate(${n(tipX)} ${n(tipY)})`}>
        <Crown lean={lean} />
        <circle cx="1" cy="5" r="3.6" fill="#6B4A1E" />
        <circle cx="7" cy="4" r="3.6" fill="#8A5A2B" />
      </g>
    </g>
  )
}

const RAFTERS = '#6B4A2B'

/** From a lifting roof sheet to broken walls. Nobody is ever drawn inside. */
export function StormHouse({
  x,
  y,
  roof,
  lamp,
  damage,
}: {
  x: number
  y: number
  roof: string
  lamp: string
  damage: number
}) {
  const hasWalls = damage < 4
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      {hasWalls ? (
        <rect x="3" y="14" width="28" height="20" rx="2" fill="#FFF1D6" />
      ) : (
        <path d="M3 34 V17 l6 5 4 -5 5 10 5 -3 4 6 4 -1 V34Z" fill="#FFF1D6" />
      )}
      {damage >= 2 && hasWalls ? (
        <path
          d="M0 16 L17 0 L34 16 M17 0 V15 M25 8 V15 M9 8 V15 M3 15 H31"
          fill="none"
          stroke={RAFTERS}
          strokeWidth="2.2"
        />
      ) : null}
      {damage < 2 ? <path d="M0 16 L17 0 L34 16 Z" fill={roof} /> : null}
      {damage === 1 ? (
        <path d="M17 -1 L40 5 L39 9 L22 7Z" fill={roof} stroke="#fff" strokeOpacity=".5" />
      ) : null}
      {damage === 2 ? <path d="M0 16 L17 0 V16 Z" fill={roof} /> : null}
      {damage === 4 ? (
        <path d="M-6 34 L18 22 L22 28 L4 36Z M20 35 L38 26 L40 33Z" fill={roof} />
      ) : null}
      {hasWalls ? (
        <>
          <rect x="8" y="20" width="7" height="7" rx="1.5" fill={lamp} stroke="#C27A33" />
          <rect x="20" y="20" width="7" height="14" rx="1.5" fill="#A0622B" />
        </>
      ) : null}
    </g>
  )
}

const LEAVES: readonly [x: number, y: number, turn: number][] = [
  [226, 176, 10],
  [150, 158, -24],
  [30, 150, 20],
  [252, 150, 40],
  [96, 144, -12],
  [204, 210, 24],
  [12, 206, -30],
  [178, 142, 8],
  [66, 162, 34],
  [238, 226, -16],
]
const SHEETS: readonly [x: number, y: number, turn: number, color: string][] = [
  [214, 164, -24, '#F2793D'],
  [128, 146, 18, '#2F7DE1'],
  [38, 172, -38, '#C9D3D8'],
]

/** What the wind carries, and the lines of the wind itself. */
function InTheAir({ level }: { level: SignalLevel }) {
  const { leaves, sheets } = STORMS[level]
  return (
    <g>
      {level >= 2 ? (
        <path
          d={[
            'M40 158 H136 q14 0 14 -10 q0 -8 -8 -8 q-7 0 -7 6',
            level >= 3 ? 'M4 186 H92 q13 0 13 -9 q0 -8 -8 -8 q-6 0 -6 5' : '',
            level >= 4 ? 'M150 184 H222 M-4 214 H50' : '',
          ].join(' ')}
          fill="none"
          stroke="#fff"
          strokeOpacity=".5"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      ) : null}
      {LEAVES.slice(0, leaves).map(([x, y, turn]) => (
        <path
          key={x}
          d="M-6 0 Q0 -5 7 0 Q0 4 -6 0Z"
          fill="#7FBF6A"
          transform={`translate(${String(x)} ${String(y)}) rotate(${String(turn)})`}
        />
      ))}
      {SHEETS.slice(0, sheets).map(([x, y, turn, color]) => (
        <g key={x} transform={`translate(${String(x)} ${String(y)}) rotate(${String(turn)})`}>
          <path d="M-12 -5 L10 -7 L13 5 L-9 7Z" fill={color} />
          <path
            d="M-6 -5.5 l3 12 M0 -6 l3 12 M6 -6.6 l3 12"
            stroke="#1E2A33"
            strokeOpacity=".35"
            strokeWidth="1.4"
          />
        </g>
      ))}
    </g>
  )
}

/** Drops spread evenly without looking like a grid, and always the same. */
function rainPath(level: SignalLevel): string {
  const [count, length, slant] = STORMS[level].rain
  const radians = (slant * Math.PI) / 180
  const across = n(Math.sin(radians) * length)
  const down = n(Math.cos(radians) * length)
  return Array.from({ length: count }, (_, index) => {
    const x = ((index * 0.618034) % 1) * 420 - 24
    const y = ((index * 0.754878) % 1) * 560 - 260
    return `M${n(x)} ${n(y)}l${across} ${down}`
  }).join('')
}

export function StormFront({ level }: { level: SignalLevel }) {
  return (
    <g>
      <InTheAir level={level} />
      <path
        d={rainPath(level)}
        fill="none"
        stroke="#DCEBF5"
        strokeOpacity={0.36}
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </g>
  )
}
