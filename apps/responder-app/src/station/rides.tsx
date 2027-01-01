import type { ReactElement } from 'react'

// What they drive, seen from the side and facing right, the way the road goes on a
// job. The wheels stand on y = 66 of a drawing that is 120 wide and 70 high.

// Light enough to be seen on the dark screen as well.
const DARK = '#4B5965'
const GLASS = '#BFE3EE'
const WHITE = '#F4F1E8'
const SHADE = '#D5D2C6'
const RED = '#C8452F'
const RED_DARK = '#9E3222'
const ORANGE = '#E08A34'
const ORANGE_DARK = '#B96A1E'
const BLUE = '#3B6FA8'
const TEAL = '#1C8285'
const GOLD = '#F2C14E'

function Wheel({ x, r = 9 }: { x: number; r?: number }) {
  return (
    <g>
      <circle cx={x} cy={66 - r} r={r} fill={DARK} />
      <circle cx={x} cy={66 - r} r={r * 0.45} fill={SHADE} />
    </g>
  )
}

const Lamp = ({ x, y }: { x: number; y: number }) => (
  <rect x={x} y={y} width="4" height="5" rx="1.5" fill={GOLD} />
)

function FireTruck() {
  return (
    <g>
      <path d="M8 20 H72 M8 26 H72" stroke={SHADE} strokeWidth="2.4" />
      <path d="M14 20 v6 M24 20 v6 M34 20 v6 M44 20 v6 M54 20 v6 M64 20 v6" stroke={SHADE} />
      <rect x="4" y="29" width="74" height="27" rx="3" fill={RED} />
      <path
        d="M80 56 V26 Q80 22 84 22 H102 Q106 22 108 26 L114 39 V53 Q114 56 111 56Z"
        fill={RED}
      />
      <path d="M4 49 H114 V53 Q114 56 111 56 H7 Q4 56 4 53Z" fill={RED_DARK} />
      <path d="M4 43 H114 v4 H4Z" fill={WHITE} />
      <path d="M94 26 H102 Q104 26 105 28 L110 38 H94Z M84 26 h7 v12 h-7Z" fill={GLASS} />
      <rect x="86" y="16" width="14" height="6" rx="3" fill={BLUE} />
      <path d="M12 32 h13 v9 H12Z M29 32 h13 v9 H29Z" fill={RED_DARK} />
      <Lamp x={110} y={46} />
      <Wheel x={24} />
      <Wheel x={95} />
    </g>
  )
}

function Ambulance() {
  return (
    <g>
      <path d="M6 20 Q6 15 11 15 H74 V56 H6Z" fill={WHITE} />
      <path
        d="M74 24 H92 Q96 24 98 28 L104 38 L112 41 Q115 42 115 46 V53 Q115 56 112 56 H74Z"
        fill={WHITE}
      />
      <path d="M6 50 H115 V53 Q115 56 112 56 H6Z" fill={SHADE} />
      <path d="M6 42 H114 v5 H6Z" fill={TEAL} />
      <path d="M80 28 H91 Q93 28 94 30 L98 38 H80Z" fill={GLASS} />
      <path d="M53 21 h6 v5 h5 v6 h-5 v5 h-6 v-5 h-5 v-6 h5Z" fill={TEAL} />
      <rect x="62" y="9" width="14" height="6" rx="3" fill={RED} />
      <Lamp x={111} y={43} />
      <Wheel x={26} />
      <Wheel x={93} />
    </g>
  )
}

function RescueTruck() {
  return (
    <g>
      <path d="M8 26 H54 M10 26 V40 M30 26 V40 M52 26 V40" stroke={DARK} strokeWidth="3" />
      <circle cx="41" cy="33" r="7" fill="none" stroke={WHITE} strokeWidth="4" />
      <path d="M41 24 v5 M41 37 v5 M32 33 h5 M45 33 h5" stroke={RED} strokeWidth="4" />
      <path
        d="M4 39 H56 V24 Q56 20 60 20 H80 Q84 20 87 24 L96 38 L112 41 Q116 42 116 46 V53 Q116 56 113 56 H7 Q4 56 4 53Z"
        fill={ORANGE}
      />
      <path d="M4 49 H116 V53 Q116 56 113 56 H7 Q4 56 4 53Z" fill={ORANGE_DARK} />
      <path d="M61 25 H70 V37 H61Z M74 25 H80 Q82 25 83 27 L89 37 H74Z" fill={GLASS} />
      <rect x="62" y="14" width="16" height="6" rx="3" fill={BLUE} />
      <Lamp x={112} y={43} />
      <Wheel x={25} r={10} />
      <Wheel x={96} r={10} />
    </g>
  )
}

function PatrolCar() {
  return (
    <g>
      <path
        d="M24 38 L34 24 Q36 21 40 21 H70 Q74 21 77 24 L90 38 L110 42 Q115 43 115 48 V53 Q115 56 112 56 H8 Q5 56 5 53 V44 Q5 39 10 39Z"
        fill={BLUE}
      />
      <path d="M38 38 H76 V56 H38Z" fill={WHITE} />
      <path d="M31 37 L38 27 H54 V37Z M58 27 H70 Q73 27 75 29 L83 37 H58Z" fill={GLASS} />
      <rect x="47" y="14" width="9" height="7" rx="3" fill={RED} />
      <rect x="56" y="14" width="9" height="7" rx="3" fill="#6FA8DC" />
      <Lamp x={111} y={44} />
      <Wheel x={25} />
      <Wheel x={92} />
    </g>
  )
}

function Motorcycle() {
  return (
    <g>
      <Wheel x={27} r={13} />
      <Wheel x={95} r={13} />
      <path d="M27 53 L44 44 M80 24 L95 53" stroke={DARK} strokeWidth="5" strokeLinecap="round" />
      <path d="M40 58 H26" stroke={SHADE} strokeWidth="5" strokeLinecap="round" />
      <path d="M44 42 H72 L78 50 Q74 60 64 60 H48 Q42 56 40 48Z" fill={DARK} />
      <path d="M50 46 h16 M50 51 h18" stroke={SHADE} strokeWidth="2.4" />
      <path
        d="M20 40 Q30 36 42 37 L54 38 Q60 28 72 28 L82 30 L79 42 L66 45 H40 Q30 46 20 44Z"
        fill={RED}
      />
      <path d="M28 36 Q42 32 56 37 Q54 41 48 41 H32Z" fill={DARK} />
      <path d="M83 40 Q96 34 108 44 L104 47 Q94 40 85 46Z" fill={RED} />
      <path d="M76 30 L84 14 Q91 18 90 32 L84 37Z" fill={GLASS} />
      <path d="M72 20 L82 23" stroke={DARK} strokeWidth="4" strokeLinecap="round" />
      <rect x="8" y="17" width="25" height="19" rx="4" fill={WHITE} />
      <path d="M8 24 h25 v4 H8Z" fill={RED} />
      <Lamp x={87} y={27} />
    </g>
  )
}

function RescueBoat() {
  return (
    <g>
      <path
        d="M8 56 H100 L116 52"
        stroke={DARK}
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M22 56 v-8 M80 56 v-8" stroke={DARK} strokeWidth="4" />
      <path d="M44 32 V20 H62 L68 32Z" fill={WHITE} />
      <path d="M50 24 h10 l3 6 H50Z" fill={GLASS} />
      <path
        d="M10 34 Q8 30 13 30 H92 Q106 30 114 22 Q113 50 88 50 H22 Q12 50 10 34Z"
        fill={ORANGE}
      />
      <path d="M11 40 H108 Q102 50 88 50 H22 Q14 50 11 40Z" fill={ORANGE_DARK} />
      <path d="M4 24 h8 v12 H4Z M7 36 v12" fill={DARK} stroke={DARK} strokeWidth="3" />
      <path d="M52 20 V9" stroke={DARK} strokeWidth="2" />
      <path d="M52 9 L62 12 L52 15Z" fill={RED} />
      <Wheel x={50} />
    </g>
  )
}

/** Names for a screen reader and for the list are in `lib/filipino`. */
export const RIDES = {
  rescue_truck: { name: 'Rescue truck', Art: RescueTruck, stickers: [6, 38] },
  fire_truck: { name: 'Fire truck', Art: FireTruck, stickers: [12, 31] },
  ambulance: { name: 'Ambulance', Art: Ambulance, stickers: [9, 38] },
  patrol_car: { name: 'Patrol car', Art: PatrolCar, stickers: [30, 40] },
  motorcycle: { name: 'Motorcycle', Art: Motorcycle, stickers: [44, 32] },
  boat: { name: 'Rescue boat', Art: RescueBoat, stickers: [24, 35] },
} as const satisfies Record<
  string,
  { name: string; Art: () => ReactElement; stickers: readonly [x: number, y: number] }
>
export type RideId = keyof typeof RIDES
