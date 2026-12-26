// The view from Bantay's hill. The sky follows the clock on ordinary days and
// the status when something is happening, so the screen changes before a word
// is read.

export type Sky = 'morning' | 'day' | 'sunset' | 'night' | 'fog' | 'active' | 'emergency'

interface Palette {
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
    sky: '#B3171D',
    glow: '#D8322F',
    orb: '#F26B4E',
    cloud: '#8F1016',
    far: '#7A0E14',
    sea: '#5C0A10',
    wave: '#A6262A',
    hill: '#3E2226',
    hillShade: '#2E171B',
    lamp: '#FFE27A',
  },
}

export function skyForHour(hour: number): Sky {
  if (hour >= 5 && hour < 10) return 'morning'
  if (hour >= 10 && hour < 16) return 'day'
  if (hour >= 16 && hour < 19) return 'sunset'
  return 'night'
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

export function TownScene({ sky }: { sky: Sky }) {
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
        <path d="M330 78 q4 -12 16 -9 q8 -11 19 -1 q14 -1 12 10 Z" />
      </g>
      <path d="M0 184 L52 140 L96 176 L150 132 L214 184 L262 156 L310 184 Z" fill={p.far} />
      <rect y="182" width="390" height="120" fill={p.sea} />
      <path
        d="M150 194 h26 M250 200 h34 M300 190 h22 M340 206 h28 M170 212 h20"
        stroke={p.wave}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <Bangka />
      <path d="M0 232 Q70 206 150 226 Q250 250 390 214 V300 H0 Z" fill={p.hill} />
      <path d="M0 268 Q120 240 240 262 Q320 274 390 256 V300 H0 Z" fill={p.hillShade} />
      <PalmTree />
      <Watchtower lamp={p.lamp} />
      <House x={6} y={226} roof="#F2793D" lamp={p.lamp} />
      <House x={94} y={236} roof="#2F7DE1" lamp={p.lamp} />
    </svg>
  )
}
