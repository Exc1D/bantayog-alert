import type { ReactElement } from 'react'
import type { Language } from '../../utils/translations.js'
import type { Palette } from './TownScene.js'

// What each town is known for, so the view from the hill is the person's own.
// Landmarks stand on y = 0, centred on x = 0, about 84 wide and 88 tall.
// Backdrops use the scene's own coordinates and the colours of its sky.

interface BackdropProps {
  palette: Palette
  /** People are only drawn outside on a calm, bright day. */
  hasPeople: boolean
  isStorm: boolean
}

export interface TownView {
  /** What people see in the picture. */
  name: Record<Language, string>
  Landmark: () => ReactElement
  Backdrop: (props: BackdropProps) => ReactElement
  /** Fields and a river below the hill instead of the sea. */
  isInland?: boolean
  /** What glows after dark, drawn over the dimmed landmark. */
  Lights?: () => ReactElement
  /** Instead of Bantay's usual hill and its two houses. */
  Shore?: (props: { palette: Palette }) => ReactElement
  /** While a wind signal is up: a boat ashore, the gold put away. */
  InStorm?: () => ReactElement
  /** What wind that breaks houses can do to it. */
  Damaged?: () => ReactElement
  /** Taken in before a storm, like a beach umbrella, or drawn bending with the wind instead. */
  isPackedInStorm?: boolean
  /** Left out when the landmark stands on Bantay's hill, in front of everything. */
  stands?: 'horizon' | 'water' | 'pier'
}

const STONE = '#FFF7E6'
const STONE_SHADE = '#DCD2BE'
const WOOD = '#8A5A2B'
const LEAF = '#2F9E5B'
const LEAF_DARK = '#23804A'
const RED = '#E8503A'
const GOLD = '#FFC93C'
const WATER = '#8ADCF5'

/** The first monument to Rizal: a plain stone pylon under a triangle in two stages. */
function RizalMonument() {
  return (
    <g>
      <path d="M-32 0 h64 v-8 h-64Z M-24 -8 h48 v-9 h-48Z" fill={STONE_SHADE} />
      <path d="M-16 -17 h32 v-20 h-32Z" fill={STONE} />
      <path d="M-13 -40 L-7 -63 H7 L13 -40Z M-6 -66 L0 -88 L6 -66Z" fill={STONE} />
      <path
        d="M4 -17 h12 v-20 h-12Z M4 -40 L3 -63 H7 L13 -40Z M0 -88 L6 -66 H2Z"
        fill={STONE_SHADE}
      />
      <path d="M-18 -37 h36 v-4 h-36Z M-9 -62 h18 v-4 h-18Z" fill="#C9BDA4" />
      <circle cy="-27" r="5" fill={GOLD} />
    </g>
  )
}

/** Surf at Bagasbas. */
function Surf({ palette, hasPeople, isStorm }: BackdropProps) {
  // The storm brings its own waves.
  if (isStorm) return <g />
  return (
    <g transform="translate(88 4)">
      <path
        d="M96 212 Q104 186 126 190 Q142 194 136 206 Q130 200 124 206 Q126 212 142 212Z"
        fill={palette.wave}
      />
      {hasPeople ? (
        <g className="scene-bob">
          <path d="M106 197 Q120 190 134 184" stroke={GOLD} strokeWidth="4" strokeLinecap="round" />
          <path
            d="M119 189 l-2 -8 5 -6 M117 181 l-5 4 M122 175 l7 2"
            fill="none"
            stroke="#25292A"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="123" cy="170" r="3.6" fill={WOOD} />
        </g>
      ) : null}
    </g>
  )
}

/** A camp on the white sand of Calaguas. */
function IslandCamp() {
  return (
    <g>
      <ellipse cy="-2" rx="44" ry="8" fill={STONE} />
      <path d="M-14 -4 L-9 -62" stroke={WOOD} strokeWidth="4" strokeLinecap="round" />
      <path d="M-44 -48 Q-20 -86 22 -57 Q-10 -62 -44 -48Z" fill={RED} />
      <path d="M-24 -55 Q-16 -73 -9 -71 Q0 -70 2 -59 Q-11 -61 -24 -55Z" fill={STONE} />
      <path d="M6 -4 L22 -32 L40 -4Z" fill={GOLD} />
      <path d="M17 -4 L22 -20 L28 -4Z" fill={WOOD} />
    </g>
  )
}

function WhiteSandIsland({ palette }: BackdropProps) {
  return (
    <g>
      <path d="M104 190 Q120 158 152 164 Q178 144 206 166 Q232 168 244 190Z" fill={palette.hill} />
      <path d="M96 191 Q170 178 252 191 Q170 200 96 191Z" fill="#FFF1D6" />
    </g>
  )
}

/** One of the boats that leave the fish port before dawn. */
function FishingBoat({ hasFlags = true }: { hasFlags?: boolean }) {
  return (
    <g>
      <path d="M-2 -20 V-74" stroke={WOOD} strokeWidth="3.5" />
      <path d="M-2 -74 L-36 -26 M-2 -74 L34 -26" stroke={STONE} strokeWidth="1.4" />
      {hasFlags ? (
        <>
          <path d="M-13 -58 l7 2 -4 8Z M9 -59 l-7 2 5 8Z M-25 -42 l7 2 -4 8Z" fill={GOLD} />
          <path d="M22 -43 l-7 2 5 8Z" fill={RED} />
        </>
      ) : null}
      <path d="M-18 -26 V-40 H18 V-26" fill={STONE} />
      <path d="M-22 -40 H22 L18 -46 H-18Z" fill={RED} />
      <path
        d="M-42 -28 Q-34 -24 -26 -24 H28 Q36 -24 44 -31 Q38 -6 24 -6 H-22 Q-36 -6 -42 -28Z"
        fill="#2F7DE1"
      />
      <path d="M-37 -17 H37 L34 -12 H-33Z" fill={STONE} />
      <path d="M-44 -2 H44" stroke={WOOD} strokeWidth="4" strokeLinecap="round" />
    </g>
  )
}

const SEVEN_ISLANDS: readonly [x: number, y: number, scale: number][] = [
  [106, 190, 0.8],
  [130, 185, 0.6],
  [152, 188, 1.1],
  [184, 184, 0.7],
  [212, 189, 1],
  [330, 186, 0.8],
  [362, 190, 1.1],
]

function SevenIslands({ palette }: BackdropProps) {
  return (
    <g>
      {SEVEN_ISLANDS.map(([x, y, scale]) => (
        <g key={x} transform={`translate(${String(x)} ${String(y)}) scale(${String(scale)})`}>
          <path d="M-14 3 Q-11 -16 0 -14 Q12 -17 15 3Z" fill={palette.hill} />
          <path d="M-5 -10 l4 -13 4 13Z M4 -9 l3 -10 4 10Z" fill={palette.hillShade} />
          <path d="M-18 3 H19 L13 7 H-12Z" fill="#FFF1D6" />
        </g>
      ))}
    </g>
  )
}

/** Gold in a pabirik, the wooden pan the town's festival is named after. */
/** Where the wind took the tiles, and the beams show. */
function BareBeams({ children }: { children: string }) {
  return <path d={children} fill="#3B2C22" stroke="#8A6A45" strokeWidth="1.6" />
}

function ParacaleChurch({ isRoofTorn = false }: { isRoofTorn?: boolean }) {
  return (
    <g>
      <path d="M-42 0 V-34 L-22 -50 L-2 -34 V0Z" fill={STONE} />
      <path d="M-47 -31 L-22 -55 L3 -31Z" fill="#A8452E" />
      <path d="M-22 -55 V-68 M-27 -63 H-17" stroke={WOOD} strokeWidth="3" />
      <path d="M-28 0 V-13 a6 6 0 0 1 12 0 V0Z" fill={WOOD} />
      <circle cx="-22" cy="-33" r="4" fill={WATER} />
      {isRoofTorn ? (
        <BareBeams>M-19 -51 L-3 -36.5 H-13 L-24 -47Z M-16 -48 L-20 -43 M-10 -43 L-14 -37</BareBeams>
      ) : null}
    </g>
  )
}

function GoldAndChurch() {
  return (
    <g>
      <ParacaleChurch />
      <path d="M-14 -21 Q15 -31 44 -21 Q38 1 15 1 Q-8 1 -14 -21Z" fill="#6B4A2B" />
      <ellipse cx="15" cy="-21" rx="29" ry="7" fill="#A8713A" />
      <path d="M-4 -20 l6 -13 11 -3 6 9 9 -5 7 11 q-19 8 -39 1Z" fill={GOLD} />
      <path d="M2 -32 l11 -3 -5 10Z M19 -25 l9 -5 -3 9Z" fill="#FFF3B0" />
      <path className="scene-bob" d="M31 -60 l4 9 9 4 -9 4 -4 9 -4 -9 -9 -4 9 -4Z" fill="#FFF3B0" />
    </g>
  )
}

function Headland({ palette }: BackdropProps) {
  return (
    <path
      d="M92 190 Q112 150 144 166 Q166 142 194 170 Q216 176 228 190Z"
      fill={palette.hillShade}
    />
  )
}

const BOARDWALK_LAMPS: readonly [x: number, y: number][] = [
  [-44, -17.5],
  [-36, -15.4],
  [-13, -17.3],
  [-5, -15.4],
  [22, -12.6],
  [33, -11.2],
]
/** The short posts of the rail, between the lamps. */
const RAIL_POSTS: readonly [x: number, y: number][] = [
  [-28, -16.8],
  [-20.5, -16.7],
  [4, -15.4],
  [13, -14.2],
  [42, -11],
  [51, -9.9],
  [57.5, -9.2],
]
const PILES: readonly [x: number, foot: number][] = [
  [-44, 0],
  [-36, 4],
  [-24, 0],
  [-13, 1],
  [-5, 4],
  [6, 0],
  [15, 3],
  [25, 1],
]

/** The Boardwalk: a concrete pier with white rails and lamps, and a long blue arched roof. */
function Boardwalk({ isRoofGone = false }: { isRoofGone?: boolean }) {
  return (
    <g>
      {/* The roofed deck stands behind the rail. */}
      <path
        d="M4 -28 V-16 M15 -28 V-15 M28 -28 V-13 M39 -28 V-12"
        stroke={STONE}
        strokeWidth="1.3"
      />
      {isRoofGone ? (
        // The wind took the roof and left its ribs, with one torn sheet.
        <>
          <path d="M8 -38.5 H17 L15 -34 L19 -31 L17 -28 H14Z" fill="#2F6FC4" />
          <path
            d="M-1 -28 Q0 -38.5 8 -38.5 Q16 -38 17 -28 M8 -38.5 H34 M17 -38.5 Q23 -36 24 -28 M26 -38.5 Q32 -36 33 -28 M34 -38.5 Q42 -38 44 -28"
            fill="none"
            stroke="#7F93AD"
            strokeWidth="1.2"
          />
        </>
      ) : (
        <>
          <path d="M8 -38.5 H34 Q42 -38 44 -28 H14Z" fill="#2F6FC4" />
          <path
            d="M17 -38.5 Q23 -36 24 -28 M26 -38.5 Q32 -36 33 -28"
            stroke="#5E9BE6"
            fill="none"
          />
          <path d="M-1 -28 Q0 -38.5 8 -38.5 Q16 -38 17 -28Z" fill="#39B3E8" />
          <path
            d="M-1 -28 Q0 -38.5 8 -38.5 Q16 -38 17 -28Z M8 -28 V-38.5 M8 -28 L1.4 -35 M8 -28 L14.6 -35 M3.5 -28 Q4 -32.8 8 -32.8 Q12 -32.8 12.5 -28"
            fill="none"
            stroke="#1F4F94"
            strokeWidth=".8"
          />
        </>
      )}
      <path
        d={PILES.map(([x, foot]) => `M${String(x)} ${String(foot)} v3.4`).join(' ')}
        stroke="#0B3B4A"
        strokeOpacity=".35"
        strokeWidth="2.4"
      />
      <path
        d={PILES.map(([x, foot]) => `M${String(x)} -11 V${String(foot)}`).join(' ')}
        stroke="#6B655C"
        strokeWidth="2.4"
      />
      <path d="M-46 -15.5 L-5 -15 L62 -7 V-2.6 L-5 -10.4 L-46 -10.9Z" fill="#8C857A" />
      <path d="M-46 -15.5 L-5 -15 L62 -7 V-5.6 L-5 -13.6 L-46 -14.1Z" fill="#C9C1B2" />
      <g fill="none" stroke={STONE}>
        <path d="M-46 -21 L-5 -20.5 L59 -12.9" strokeWidth="1" />
        <path d="M-46 -18.2 L-5 -17.7 L59 -10.1" strokeWidth="4.6" strokeDasharray=".5 1.4" />
      </g>
      {RAIL_POSTS.map(([x, y]) => (
        <path
          key={x}
          d="M-1 2.4 V-5.4 H1 V2.4Z M-1.3 -6.2 H1.3 V-5 H-1.3Z"
          transform={`translate(${String(x)} ${String(y)})`}
          fill={STONE}
        />
      ))}
      {BOARDWALK_LAMPS.map(([x, y]) => (
        <g key={x} transform={`translate(${String(x)} ${String(y)})`}>
          <path d="M-1 3 V-15 H1 V3Z" fill={STONE} />
          <path d="M.3 3 V-15 H1 V3Z" fill={STONE_SHADE} />
          <path d="M-1.6 -15 H1.6 V-13.8 H-1.6Z" fill={STONE_SHADE} />
          <circle cy="-16.6" r="1.7" fill="#FFFFFF" stroke={STONE_SHADE} strokeWidth=".4" />
        </g>
      ))}
    </g>
  )
}

/** After sunset the ball lamps light up, over the dimmed pier. */
function BoardwalkLights() {
  return (
    <g fill="#FFE9A3">
      {BOARDWALK_LAMPS.map(([x, y]) => (
        <g key={x} transform={`translate(${String(x)} ${String(y - 16.6)})`}>
          <circle r="5" opacity=".28" />
          <circle r="1.9" />
        </g>
      ))}
    </g>
  )
}

/** The green hills across Mambulao Bay. */
function BayHills({ palette }: BackdropProps) {
  return (
    <g>
      <path
        d="M-5 188 V138 Q30 136 62 148 Q104 156 146 168 Q200 174 250 177 Q320 175 395 176 V188Z"
        fill={palette.hillShade}
      />
      <path
        d="M-5 188 V162 Q40 158 84 171 Q160 180 240 182 Q320 180 395 181 V188Z"
        fill={palette.hill}
      />
    </g>
  )
}

// One low wall of fitted stones along the water.
const SEAWALL =
  'M-5 262 Q60 264 112 253 Q160 242 196 223 Q216 210 250 204 Q224 220 204 234 Q166 256 116 268 Q60 279 -5 277Z'
const SEAWALL_JOINTS =
  'M14 263 l2 7 l-4 7 M34 263 l-2 8 M46 262 l3 6 l-2 8 M66 261 l1 7 M84 258 l3 7 l-2 9 M102 255 l3 7 M118 251 l5 7 l-2 8 M138 247 l4 7 M154 241 l5 7 l0 7 M172 234 l5 7 M186 228 l6 7 l1 6 M204 218 l6 7 M-5 270 Q30 272 49 269 M50 269 Q80 268 105 262 M123 258 Q150 252 177 241'

/** The seawall and the grass along the road, where people stand to look at the bay. */
function Seaside({ palette }: { palette: Palette }) {
  return (
    <g>
      <path
        d="M0 270 Q110 270 170 246 Q226 212 262 208 Q330 200 390 204 V300 H0Z"
        fill={palette.hill}
      />
      <path d="M0 290 Q150 288 250 262 Q330 244 390 244 V300 H0Z" fill={palette.hillShade} />
      <path d={SEAWALL} fill="#B5AB9B" />
      <path
        d={SEAWALL_JOINTS}
        fill="none"
        stroke="#7F766A"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </g>
  )
}

/** The shrine of the Black Nazarene, and the mangroves across the river from it. */
function Shrine({ isRoofTorn = false }: { isRoofTorn?: boolean }) {
  return (
    <g>
      <path d="M-28 0 V-38 L0 -58 L28 -38 V0Z" fill="#FFF1D6" />
      <path d="M-34 -34 L0 -62 L34 -34 L28 -32 L0 -54 L-28 -32Z" fill="#A8452E" />
      <path d="M22 0 V-60 H40 V0Z" fill="#F2DFBB" />
      <path d="M19 -59 L31 -76 L43 -59Z" fill="#A8452E" />
      <path d="M31 -76 V-89 M26 -84 H36" stroke={WOOD} strokeWidth="3" />
      <path d="M26 -38 v-9 a5 5 0 0 1 10 0 v9Z" fill={WOOD} />
      <path d="M-8 0 V-18 a8 8 0 0 1 16 0 V0Z" fill="#7B1F2B" />
      <circle cy="-37" r="5.5" fill={GOLD} />
      <path d="M-21 -10 v-10 a4 4 0 0 1 8 0 v10Z M13 -10 v-10 a4 4 0 0 1 8 0 v10Z" fill={WATER} />
      {isRoofTorn ? (
        <BareBeams>
          M-30 -36.5 L-8 -54.5 L-3 -50 L-24 -33.5Z M-22 -43 L-17 -38 M-14 -49 L-9 -45
        </BareBeams>
      ) : null}
    </g>
  )
}

function Mangroves({ palette }: BackdropProps) {
  return (
    <g>
      {[104, 130, 156, 182, 208].map((x, index) => (
        <g key={x} transform={`translate(${String(x)} ${String(206 + (index % 2) * 4)})`}>
          <path
            d="M0 -14 V-6 Q-9 -4 -11 8 M0 -6 Q9 -4 11 8 M0 -6 V9"
            fill="none"
            stroke="#7A4F2A"
            strokeWidth="2.6"
          />
          <path
            d="M-16 -12 Q-19 -28 -6 -28 Q0 -38 8 -30 Q20 -28 16 -12 Q0 -5 -16 -12Z"
            fill={index % 2 ? palette.hill : palette.hillShade}
          />
        </g>
      ))}
    </g>
  )
}

/** The arch every bus passes on the way into the region. */
function GatewayArch() {
  return (
    <g>
      <path d="M-12 -30 H12 L36 0 H-36Z" fill="#5F6B66" />
      <path d="M-1.4 -28 h2.8 l.8 7 h-4.4Z M-2.6 -16 h5.2 l1.4 12 h-8Z" fill={GOLD} />
      <path d="M-42 0 V-66 H-28 V0Z M28 0 V-66 H42 V0Z" fill={STONE} />
      <path d="M-34 0 V-66 H-28 V0Z M36 0 V-66 H42 V0Z" fill={STONE_SHADE} />
      <path
        d="M-46 -52 Q0 -88 46 -52 V-68 Q0 -104 -46 -68Z"
        fill="#0D7377"
        transform="translate(0 8)"
      />
      <text
        y="-62"
        textAnchor="middle"
        fontSize="15"
        fontWeight="800"
        letterSpacing="1.5"
        fill="#FFF7E6"
        className="font-display"
      >
        BICOL
      </text>
    </g>
  )
}

/** Mag-asawang Bato: two rocks side by side, like husband and wife. */
function TwinRocks({ palette }: BackdropProps) {
  return (
    <g>
      <path d="M100 204 Q102 166 114 160 Q126 166 128 204Z" fill="#7B8A84" />
      <path d="M114 160 Q126 166 128 204 H116Z" fill="#5F6B66" />
      <path d="M130 206 Q132 178 141 174 Q151 180 153 206Z" fill="#7B8A84" />
      <path d="M141 174 Q151 180 153 206 H143Z" fill="#5F6B66" />
      <path d="M94 206 h66" stroke={palette.wave} strokeWidth="3.4" strokeLinecap="round" />
    </g>
  )
}

function MountLabo() {
  return (
    <g>
      <path d="M-44 0 Q-22 -26 -10 -72 Q-6 -84 0 -80 Q7 -86 11 -72 Q24 -26 44 0Z" fill="#2F7D63" />
      <path d="M0 -80 Q7 -86 11 -72 Q24 -26 44 0 H14 Q12 -44 0 -80Z" fill="#256650" />
      <path d="M-11 -68 Q0 -60 12 -67 L10 -76 Q6 -84 0 -80 Q-6 -84 -9 -76Z" fill="#8AA88A" />
      <path
        d="M-36 -30 q7 -7 15 -2 q10 -7 19 0 q-15 7 -34 2Z M6 -44 q7 -6 14 -1 q9 -5 16 1 q-13 6 -30 0Z"
        fill="#fff"
        opacity=".85"
      />
    </g>
  )
}

function RiceFields({ palette }: BackdropProps) {
  return (
    <g fill="none" strokeLinecap="round">
      <path
        d="M96 204 q20 -7 40 0 t40 0 t40 0 M104 213 q20 -7 40 0 t40 0 t40 0 M270 202 q20 -7 40 0 t40 0 t40 0"
        stroke={palette.hill}
        strokeWidth="3.4"
      />
    </g>
  )
}

/** Rahug, a bunch of coconuts, gave the town's festival its name. */
function CoconutGrove() {
  return (
    <g>
      {(
        [
          [-24, -48, 0.85],
          [22, -54, 0.9],
          [0, -72, 1.1],
        ] as const
      ).map(([x, top, scale]) => (
        <g key={x}>
          <path
            d={`M${String(x)} 0 Q${String(x + 5)} ${String(top / 2)} ${String(x)} ${String(top)}`}
            fill="none"
            stroke={WOOD}
            strokeWidth="6"
          />
          <g transform={`translate(${String(x)} ${String(top)}) scale(${String(scale)})`}>
            <path
              d="M0 0 Q-18 -14 -28 2 Q-13 -3 0 0 Q-17 3 -21 18 Q-10 4 0 0 Q17 -14 28 2 Q13 -3 0 0 Q18 3 22 18 Q11 4 0 0 Q-3 -18 9 -20 Q4 -10 0 0Z"
              fill={x === 0 ? LEAF : LEAF_DARK}
              stroke={x === 0 ? LEAF : LEAF_DARK}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <g fill="#C98A3A">
              <circle cx="-5" cy="6" r="5" />
              <circle cx="5" cy="6" r="5" />
              <circle cy="12" r="5" />
            </g>
          </g>
        </g>
      ))}
      <circle cx="-9" cy="-4" r="6" fill={WOOD} />
      <circle cx="4" cy="-4" r="6" fill="#A8713A" />
      <circle cx="-3" cy="-13" r="6" fill="#C98A3A" />
    </g>
  )
}

function Forest({ palette }: BackdropProps) {
  return (
    <path
      d="M88 194 q4 -18 16 -14 q6 -16 18 -8 q10 -16 22 -4 q12 -14 22 0 q14 -12 22 4 q14 -6 18 8 q14 -2 16 14Z"
      fill={palette.hillShade}
    />
  )
}

/** Nacali: one tall fall into a cold, clear basin. */
function TallFalls() {
  return (
    <g>
      <path
        d="M-42 0 Q-40 -52 -28 -72 Q-18 -88 0 -84 Q22 -90 31 -70 Q42 -48 42 0Z"
        fill="#5F6B66"
      />
      <path d="M6 -84 Q24 -89 31 -70 Q42 -48 42 0 H12Z" fill="#4C5753" />
      <path d="M-8 -82 H9 L13 -4 H-13Z" fill={WATER} />
      <path
        className="scene-bob"
        d="M-4 -72 v24 M4 -62 v26 M-6 -38 v22 M5 -26 v16"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <ellipse cy="-3" rx="34" ry="7" fill="#C9F0FB" />
      <path
        d="M-44 -46 q12 -20 26 -12 q-10 8 -14 20Z M-36 -76 q14 -14 26 -5 q-12 4 -17 14Z M44 -50 q-12 -20 -25 -12 q10 8 13 20Z M36 -78 q-14 -13 -26 -4 q12 4 17 14Z"
        fill={LEAF}
      />
    </g>
  )
}

/** Mananap: wide water over two ledges. No swimmers: this is also drawn in a storm. */
function WideFalls() {
  return (
    <g>
      <path d="M-44 0 V-46 Q-36 -66 -14 -62 Q8 -70 26 -60 Q44 -58 44 -38 V0Z" fill="#6C6A5C" />
      <path d="M-26 -61 Q4 -68 26 -60 L22 -34 H30 L32 -5 H-32 L-28 -34 H-22Z" fill={WATER} />
      <path d="M-29 -34 H30" stroke="#C9F0FB" strokeWidth="5" strokeLinecap="round" />
      <path
        className="scene-bob"
        d="M-14 -56 v14 M0 -58 v18 M13 -55 v13 M-18 -26 v12 M-4 -24 v10 M14 -26 v12"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <ellipse cy="-3" rx="44" ry="8" fill="#C9F0FB" />
      <path
        d="M-46 -44 q8 -20 24 -16 q-10 8 -12 20Z M46 -40 q-6 -22 -24 -20 q12 8 14 20Z M-22 -62 q10 -16 24 -8 q-10 2 -14 10Z"
        fill={LEAF}
      />
    </g>
  )
}

function RidgeOfTrees({ palette, isStorm }: BackdropProps) {
  return (
    <g>
      <path d="M86 200 L128 146 L168 178 L206 138 L252 200Z" fill={palette.hillShade} />
      <Forest palette={palette} hasPeople={false} isStorm={isStorm} />
    </g>
  )
}

/** The long hanging bridge over the river at San Jose. */
function HangingBridge() {
  return (
    <g>
      <ellipse cy="-3" rx="42" ry="7" fill={WATER} />
      <path d="M-24 -3 h12 M2 -1 h16" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M-38 0 V-62 M-30 0 V-62 M30 0 V-62 M38 0 V-62"
        stroke={WOOD}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path d="M-40 -58 H-28 M28 -58 H40" stroke={WOOD} strokeWidth="4" strokeLinecap="round" />
      <path
        d="M-30 -58 Q0 -22 30 -58 M-30 -32 Q0 -14 30 -32"
        fill="none"
        stroke="#6B4A1E"
        strokeWidth="3"
      />
      <path
        d="M-20 -47 V-26 M-10 -41 V-23 M0 -40 V-22 M10 -41 V-23 M20 -47 V-26"
        stroke="#6B4A1E"
        strokeWidth="1.8"
      />
      <path d="M-30 -30 Q0 -12 30 -30" fill="none" stroke={GOLD} strokeWidth="4.5" />
    </g>
  )
}

export const TOWN_VIEWS: Record<string, TownView> = {
  basud: {
    name: { en: 'Coconut groves', fil: 'Mga niyugan' },
    Landmark: CoconutGrove,
    isPackedInStorm: true,
    Backdrop: Forest,
  },
  capalonga: {
    name: { en: 'Shrine of the Black Nazarene', fil: 'Dambana ng Itim na Nazareno' },
    Landmark: () => <Shrine />,
    Damaged: () => <Shrine isRoofTorn />,
    Backdrop: Mangroves,
  },
  daet: {
    name: { en: 'The first Rizal monument', fil: 'Ang unang monumento ni Rizal' },
    Landmark: RizalMonument,
    Backdrop: Surf,
  },
  'jose-panganiban': {
    name: { en: 'The Boardwalk', fil: 'Ang Boardwalk' },
    Landmark: () => <Boardwalk />,
    Damaged: () => <Boardwalk isRoofGone />,
    Lights: BoardwalkLights,
    Backdrop: BayHills,
    Shore: Seaside,
    stands: 'pier',
  },
  labo: {
    name: { en: 'Mount Labo', fil: 'Bundok Labo' },
    Landmark: MountLabo,
    Backdrop: RiceFields,
    isInland: true,
    stands: 'horizon',
  },
  mercedes: {
    name: { en: 'Boats of the fish port', fil: 'Mga bangka sa pantalan ng isda' },
    Landmark: () => <FishingBoat />,
    Backdrop: SevenIslands,
    stands: 'water',
    InStorm: () => <FishingBoat hasFlags={false} />,
    Damaged: () => (
      <g transform="rotate(-13)">
        <FishingBoat hasFlags={false} />
      </g>
    ),
  },
  paracale: {
    name: { en: 'Gold in the pabirik', fil: 'Ginto sa pabirik' },
    Landmark: GoldAndChurch,
    InStorm: () => <ParacaleChurch />,
    Damaged: () => <ParacaleChurch isRoofTorn />,
    Backdrop: Headland,
  },
  'san-lorenzo-ruiz': {
    name: { en: 'Nacali Falls', fil: 'Talon ng Nacali' },
    Landmark: TallFalls,
    Backdrop: RidgeOfTrees,
    isInland: true,
  },
  'san-vicente': {
    name: { en: 'Mananap Falls', fil: 'Talon ng Mananap' },
    Landmark: WideFalls,
    Backdrop: RidgeOfTrees,
    isInland: true,
  },
  'santa-elena': {
    name: { en: 'Welcome arch', fil: 'Arko ng pagsalubong' },
    Landmark: GatewayArch,
    Backdrop: TwinRocks,
  },
  talisay: {
    name: { en: 'Hanging bridge', fil: 'Hanging bridge' },
    Landmark: HangingBridge,
    Backdrop: RiceFields,
    isInland: true,
  },
  vinzons: {
    name: { en: 'Calaguas', fil: 'Calaguas' },
    Landmark: IslandCamp,
    isPackedInStorm: true,
    Backdrop: WhiteSandIsland,
  },
}
