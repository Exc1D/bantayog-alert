import type { StatusIcon } from '../../utils/status-registry.js'

/** Nobody's name or photo is shown, so every neighbor is the same friendly face. */
export function Neighbor({ badge }: { badge?: { icon: StatusIcon; color: string } }) {
  return (
    <span className="relative block h-12 w-12 shrink-0">
      <svg viewBox="0 0 48 48" aria-hidden="true" className="h-12 w-12">
        <circle cx="24" cy="24" r="24" fill="#FFC93C" />
        <path d="M8 42 Q10 31 24 31 Q38 31 40 42 A24 24 0 0 1 8 42Z" fill="#0D7377" />
        <circle cx="24" cy="21" r="10" fill="#C98B5A" />
        <path d="M13 20 Q12 8 24 8 Q36 8 35 20 Q31 13 24 14 Q17 13 13 20Z" fill="#3A2417" />
        <circle cx="20.5" cy="21" r="1.4" fill="#25292A" />
        <circle cx="27.5" cy="21" r="1.4" fill="#25292A" />
        <path
          d="M20 25 Q24 28.5 28 25"
          fill="none"
          stroke="#25292A"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      {badge ? (
        <span
          className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-solid border-white text-white"
          style={{ backgroundColor: badge.color }}
        >
          <badge.icon size={13} />
        </span>
      ) : null}
    </span>
  )
}
