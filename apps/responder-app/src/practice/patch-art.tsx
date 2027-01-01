import type { ReactElement } from 'react'
import type { DrillId } from './patches'

// Round patches like the ones on a uniform, 64 wide.

const INK = '#25313B'
const CREAM = '#FFF1D6'

function Round({ color, children }: { color: string; children: ReactElement }) {
  return (
    <g>
      <circle cx="32" cy="32" r="31" fill={CREAM} />
      <circle cx="32" cy="32" r="27" fill={color} />
      {children}
    </g>
  )
}

const Cat = () => (
  <Round color="#7FB7C9">
    <g>
      <path d="M8 46 L32 34 L56 46 Q48 59 32 59 Q16 59 8 46Z" fill="#C8452F" />
      <path d="M20 20 L23 9 L30 15 H34 L41 9 L44 20 Q46 36 32 37 Q18 36 20 20Z" fill="#E39A4C" />
      <path d="M26 23 v4 M38 23 v4" stroke={INK} strokeWidth="3.4" strokeLinecap="round" />
      <path d="M32 28 q-3 4 -6 1 M32 28 q3 4 6 1" stroke={INK} strokeWidth="2" fill="none" />
      <path
        d="M43 33 Q54 34 50 22"
        stroke="#C27A33"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
    </g>
  </Round>
)

const Carabao = () => (
  <Round color="#8DB87A">
    <g>
      <path
        d="M20 26 Q4 24 9 10 M44 26 Q60 24 55 10"
        stroke={CREAM}
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M18 24 Q32 14 46 24 Q48 42 40 52 Q32 57 24 52 Q16 42 18 24Z" fill="#5E6474" />
      <ellipse cx="32" cy="47" rx="10" ry="7" fill="#828A9C" />
      <path
        d="M21 33 q3 3 6 0 M37 33 q3 3 6 0"
        stroke={INK}
        strokeWidth="2.6"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M28 47 v1 M36 47 v1" stroke={INK} strokeWidth="3" strokeLinecap="round" />
    </g>
  </Round>
)

const Kite = () => (
  <Round color="#5E86B5">
    <g>
      <path d="M32 8 L47 26 L32 44 L17 26Z" fill="#F2C14E" />
      <path d="M32 8 L47 26 H17Z" fill="#C8452F" />
      <path
        d="M32 44 q-8 5 0 9 q6 3 1 6"
        stroke={CREAM}
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
    </g>
  </Round>
)

const Tricycle = () => (
  <Round color="#D9A95B">
    <g>
      <path d="M12 40 V24 Q12 18 18 18 H36 Q40 18 41 22 L44 40Z" fill="#3B6FA8" />
      <path d="M17 24 h9 v8 h-9Z M29 24 h7 l2 8 h-9Z" fill="#BFE3EE" />
      <path d="M41 40 L50 40 M46 26 L52 44" stroke={INK} strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="21" cy="45" r="7" fill={INK} />
      <circle cx="52" cy="45" r="6" fill={INK} />
      <path d="M7 47 Q18 42 32 47 T57 47 Q48 59 32 59 Q16 59 7 47Z" fill="#8A5A2B" />
    </g>
  </Round>
)

const Geese = () => (
  <Round color="#8AA5A0">
    <g>
      <path
        d="M14 42 Q24 30 38 38 Q38 24 34 16 Q36 8 43 12 Q48 24 46 42 Q40 56 26 54 Q16 52 14 42Z"
        fill={CREAM}
      />
      <path d="M43 12 L55 15 L45 18 L54 21 L43 21Z" fill="#E08A34" />
      <path d="M38 12 L43 13" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="41" cy="16" r="1.8" fill={INK} />
      <path d="M20 43 Q28 36 36 44 Q28 51 20 43Z" fill="#D8CDB4" />
    </g>
  </Round>
)

export const PATCHES: Record<DrillId, () => ReactElement> = {
  ...{ cat: Cat, carabao: Carabao, kite: Kite, tricycle: Tricycle, geese: Geese },
}
