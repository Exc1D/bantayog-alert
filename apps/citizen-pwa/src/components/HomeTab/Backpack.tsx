import type { ReactElement } from 'react'
import type { GoBagItem } from './go-bag.js'

// Each packed item shows somewhere on the bag: poking out of the top, or on
// the front. Drawn back to front.
const BEHIND: Partial<Record<GoBagItem, ReactElement>> = {
  radio: (
    <g>
      <path d="M34 34 L26 6" stroke="#4A4F5C" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="22" y="20" width="24" height="26" rx="3" fill="#4A4F5C" />
      <circle cx="34" cy="30" r="5" fill="#C9CFDA" />
    </g>
  ),
  papers: <path d="M66 12 h15 l5 5 V46 H66Z" fill="#fff" stroke="#B8C4CC" strokeWidth="1.4" />,
  water: (
    <g>
      <rect x="14" y="14" width="14" height="34" rx="4" fill="#6CC4F5" />
      <rect x="17" y="8" width="8" height="7" rx="2" fill="#1C6FB8" />
    </g>
  ),
  light: (
    <g>
      <path d="M50 8 h16 l-3 10 h-10Z" fill="#FFC93C" />
      <rect x="53" y="18" width="10" height="28" rx="2" fill="#37474F" />
    </g>
  ),
  food: (
    <g>
      <rect x="40" y="22" width="16" height="24" rx="3" fill="#C9CFDA" />
      <rect x="40" y="27" width="16" height="10" fill="#E8503A" />
    </g>
  ),
  power: (
    <g>
      <rect x="76" y="22" width="13" height="26" rx="3" fill="#1E7B34" />
      <path d="M84 26 l-5 8 h4 l-2 7 6 -9 h-4Z" fill="#FFF3B0" />
    </g>
  ),
}

const IN_FRONT: Partial<Record<GoBagItem, ReactElement>> = {
  clothes: (
    <g>
      <rect x="12" y="32" width="76" height="14" rx="7" fill="#2F7DE1" />
      <path d="M28 32 v14 M72 32 v14" stroke="#FFC93C" strokeWidth="4" />
    </g>
  ),
  hygiene: (
    <g>
      <rect x="30" y="58" width="4" height="20" rx="2" fill="#fff" />
      <rect x="29" y="54" width="8" height="8" rx="2" fill="#8FD4CA" />
    </g>
  ),
  cash: <path d="M58 60 l14 -3 3 14 -14 3Z" fill="#8FC77A" stroke="#4E8A3A" strokeWidth="1.4" />,
}

const ON_POCKET: Partial<Record<GoBagItem, ReactElement>> = {
  firstAid: (
    <g>
      <circle cx="50" cy="88" r="10" fill="#fff" />
      <path d="M50 82 v12 M44 88 h12" stroke="#C21F1F" strokeWidth="4" strokeLinecap="round" />
    </g>
  ),
  medicine: (
    <g transform="rotate(-24 70 90)">
      <rect x="62" y="86" width="16" height="8" rx="4" fill="#FFC93C" />
      <path d="M70 86 h4 a4 4 0 0 1 0 8 h-4Z" fill="#fff" />
    </g>
  ),
  whistle: (
    <g>
      <path d="M16 62 q-6 8 -2 14" fill="none" stroke="#fff" strokeWidth="1.8" />
      <path d="M8 76 h12 v5 a6 6 0 1 1 -12 0Z" fill="#FFC93C" />
    </g>
  ),
}

function drawn(art: Partial<Record<GoBagItem, ReactElement>>, packed: readonly GoBagItem[]) {
  return packed.map((item) => <g key={item}>{art[item]}</g>)
}

/** The go-bag itself. It fills up as items are ticked off. */
export function Backpack({
  packed,
  className = '',
}: {
  packed: readonly GoBagItem[]
  className?: string
}) {
  return (
    <svg viewBox="0 0 100 110" aria-hidden="true" className={className}>
      <path
        d="M38 40 V30 Q38 20 50 20 Q62 20 62 30 V40"
        fill="none"
        stroke="#8E2615"
        strokeWidth="5"
      />
      {drawn(BEHIND, packed)}
      <rect x="10" y="38" width="80" height="70" rx="18" fill="#E8503A" />
      {drawn(IN_FRONT, packed)}
      <rect x="22" y="72" width="56" height="32" rx="10" fill="#F27A5E" />
      <path d="M24 78 H76" stroke="#B93621" strokeWidth="3" strokeLinecap="round" />
      {drawn(ON_POCKET, packed)}
    </svg>
  )
}
