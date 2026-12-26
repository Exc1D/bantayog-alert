import type { ReactElement } from 'react'
import { levelOfSky } from '../../lib/wind-signal.js'
import type { Sky } from './TownScene.js'

// Bantay, the dog who watches over the town. Each mood has its own pose, so he
// reads at arm's length. He is a second way to see the status, never the only
// one: the text beside him always says it in words.

export type BantayMood = 'happy' | 'alert' | 'alarm' | 'lost'

// Coat colours come from CSS so .bantay-night can dim them.
const FUR = 'var(--fur, #E39A4C)'
const FUR_DARK = 'var(--fur-dark, #C27A33)'
const CREAM = 'var(--cream, #FFF1D6)'
const INK = '#2B1D14'
const TONGUE = 'var(--tongue, #F0718A)'
const SUN_RAYS = [0, 45, 90, 135, 180, 225, 270, 315]

const EAR_TILT: Record<BantayMood, readonly [left: number, right: number]> = {
  happy: [0, 0],
  alert: [8, 8],
  alarm: [12, 12],
  lost: [-34, -34],
}

const BROWS: Record<BantayMood, string> = {
  happy: 'M70 61 Q77 56 84 61 M116 61 Q123 56 130 61',
  alert: 'M69 59 Q76 52 84 57 M116 57 Q124 52 131 59',
  alarm: 'M68 56 L85 63 M132 56 L115 63',
  lost: 'M69 63 L83 57 M131 63 L117 57',
}

function Ear({ isRight = false, tilt, isUp }: { isRight?: boolean; tilt: number; isUp: boolean }) {
  return (
    <g transform={`${isRight ? 'translate(200 0) scale(-1 1) ' : ''}rotate(${String(tilt)} 70 66)`}>
      <path d="M53 76 C44 48 45 25 54 16 C59 11 64 14 69 20 L98 46 Z" fill={FUR} />
      <path d="M60 60 C55 44 56 33 60 28 C67 33 75 40 82 47 Z" fill={FUR_DARK} />
      {isUp ? null : (
        <path
          d="M47 39 C45 24 49 13 56 13 C66 14 73 25 76 34 C65 31 54 33 47 39 Z"
          fill={FUR_DARK}
        />
      )}
    </g>
  )
}

function Mouth({ mood }: { mood: BantayMood }) {
  if (mood === 'happy') {
    return (
      <>
        <path d="M82 107 Q100 121 118 107 Q117 131 100 132 Q83 131 82 107Z" fill={INK} />
        <path d="M90 121 Q100 112 110 121 Q110 139 100 139 Q90 139 90 121Z" fill={TONGUE} />
        <path d="M100 119 V131" stroke="#D4536F" strokeWidth="2" strokeLinecap="round" />
      </>
    )
  }
  if (mood === 'alarm') {
    return (
      <>
        <path d="M85 109 Q100 105 115 109 Q119 132 100 134 Q81 132 85 109Z" fill={INK} />
        <path d="M91 127 Q100 118 109 127 Q105 133 100 133 Q95 133 91 127Z" fill={TONGUE} />
      </>
    )
  }
  return (
    <path
      d={mood === 'lost' ? 'M89 116 Q100 109 111 116' : 'M88 112 Q94 117 100 111 Q106 117 112 112'}
      fill="none"
      stroke={INK}
      strokeWidth="3.6"
      strokeLinecap="round"
    />
  )
}

function Eyes({ mood }: { mood: BantayMood }) {
  const isWide = mood === 'alert' || mood === 'alarm'
  return (
    <g className="bantay-blink">
      {[77, 123].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="80" rx={isWide ? 9 : 8} ry={isWide ? 11 : 9.5} fill={INK} />
          <circle cx={mood === 'lost' ? x - 1 : x + 3} cy={isWide ? 75 : 76} r="3.3" fill="#fff" />
          {mood === 'happy' ? <circle cx={x - 2.5} cy="84" r="1.5" fill="#fff" /> : null}
        </g>
      ))}
    </g>
  )
}

function SittingBody() {
  return (
    <>
      <path
        d="M100 116 C64 116 53 160 48 190 C46 206 56 212 70 212 H130 C144 212 154 206 152 190 C147 160 136 116 100 116Z"
        fill={FUR}
      />
      <path
        d="M100 134 C76 134 74 160 82 178 C87 188 113 188 118 178 C126 160 124 134 100 134Z"
        fill={CREAM}
      />
      <path
        d="M48 190 C50 168 68 170 72 188 C75 202 72 212 62 212 C52 212 46 204 48 190Z M152 190 C150 168 132 170 128 188 C125 202 128 212 138 212 C148 212 154 204 152 190Z"
        fill={FUR_DARK}
      />
      <path
        d="M78 176 Q88 168 100 178 V206 Q100 214 89 214 H79 Q70 214 72 204Z M122 176 Q112 168 100 178 V206 Q100 214 111 214 H121 Q130 214 128 204Z"
        fill={FUR}
      />
      <path
        d="M72 199 Q85 194 100 199 V206 Q100 214 89 214 H79 Q70 214 72 199Z M128 199 Q115 194 100 199 V206 Q100 214 111 214 H121 Q130 214 128 199Z"
        fill={CREAM}
      />
      <path
        d="M81 207 v5 M89 207 v5 M100 184 v28 M111 207 v5 M119 207 v5"
        stroke={FUR_DARK}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </>
  )
}

function Bandana() {
  return (
    <>
      <path
        d="M58 126 Q100 152 142 126 Q143 140 130 147 Q114 156 104 172 Q100 178 96 172 Q86 156 70 147 Q57 140 58 126Z"
        fill="#0D7377"
      />
      <path
        d="M58 126 Q100 152 142 126 Q143 132 141 136 Q100 160 59 136 Q57 132 58 126Z"
        fill="#095457"
      />
      <circle cx="100" cy="157" r="4.4" fill="#FFC93C" />
      <g stroke="#FFC93C" strokeWidth="2" strokeLinecap="round">
        {SUN_RAYS.map((angle) => (
          <path key={angle} d="M100 150.4 v-2.4" transform={`rotate(${String(angle)} 100 157)`} />
        ))}
      </g>
    </>
  )
}

/** The bag packed on calm days, worn when it is time to go. */
function WornBag() {
  return (
    <g>
      <rect x="112" y="92" width="62" height="54" rx="14" fill="#E8503A" />
      <path
        d="M112 112 V106 Q112 92 126 92 H160 Q174 92 174 106 V112 Q143 126 112 112Z"
        fill="#B93621"
      />
      <rect x="126" y="122" width="34" height="18" rx="6" fill="#F27A5E" />
      <path d="M143 126 v10 M138 131 h10" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <rect x="116" y="82" width="54" height="13" rx="6.5" fill="#2F7DE1" />
      <path d="M128 82 v13 M158 82 v13" stroke="#FFC93C" strokeWidth="4" />
    </g>
  )
}

function Leg({ x, isFar = false, lean = 0 }: { x: number; isFar?: boolean; lean?: number }) {
  return (
    <g transform={`rotate(${String(lean)} ${String(x)} 168)`}>
      <rect x={x - 10} y="160" width="20" height="54" rx="9" fill={isFar ? FUR_DARK : FUR} />
      {isFar ? null : (
        <path d={`M${String(x - 10)} 201 h20 v4 q0 9 -9 9 h-2 q-9 0 -9 -9Z`} fill={CREAM} />
      )}
    </g>
  )
}

/** On his feet, facing the town. Braced: legs planted wide, hackles up. */
function StandingBody({ isBraced, hasBag }: { isBraced: boolean; hasBag: boolean }) {
  const lean = isBraced ? 13 : 0
  return (
    <>
      <path
        d={
          isBraced
            ? 'M176 138 C190 128 192 108 188 90'
            : 'M174 144 C196 140 202 116 188 104 C180 98 170 104 174 113'
        }
        fill="none"
        stroke={FUR}
        strokeWidth="15"
        strokeLinecap="round"
      />
      <path
        d={isBraced ? 'M190 104 L188 90' : 'M188 104 C180 98 170 104 174 113'}
        fill="none"
        stroke={CREAM}
        strokeWidth="15"
        strokeLinecap="round"
      />
      <Leg x={104} isFar lean={lean} />
      <Leg x={152} isFar lean={-lean} />
      <path
        d="M66 134 C80 114 150 116 172 126 C190 136 188 168 174 180 C150 188 110 188 86 182 C64 174 58 152 66 134Z"
        fill={FUR}
      />
      <ellipse cx="80" cy="158" rx="17" ry="22" fill={CREAM} />
      <ellipse cx="166" cy="162" rx="18" ry="22" fill={FUR_DARK} opacity=".55" />
      <Leg x={82} lean={lean} />
      <Leg x={168} lean={-lean} />
      {isBraced && !hasBag ? (
        <path d="M116 122 l5 -11 l7 9 l6 -12 l7 11 l6 -11 l6 11 l6 -9 l4 11Z" fill={FUR_DARK} />
      ) : null}
      {hasBag ? <WornBag /> : null}
    </>
  )
}

/** Both ears blown the same way, away from the wind. */
const EARS_IN_WIND = [24, -20] as const

function Head({ mood, isWindy = false }: { mood: BantayMood; isWindy?: boolean }) {
  const [leftTilt, rightTilt] = isWindy ? EARS_IN_WIND : EAR_TILT[mood]
  const earsUp = mood === 'alert' || mood === 'alarm'
  return (
    <g className="bantay-head">
      <Ear tilt={leftTilt} isUp={earsUp} />
      <Ear tilt={rightTilt} isUp={earsUp} isRight />
      <path
        d="M100 36 C64 36 46 58 46 88 C46 116 70 137 100 137 C130 137 154 116 154 88 C154 58 136 36 100 36Z"
        fill={FUR}
      />
      <path
        d="M100 38 C95 52 95 66 90 78 C74 86 66 98 70 112 C75 128 88 135 100 135 C112 135 125 128 130 112 C134 98 126 86 110 78 C105 66 105 52 100 38Z"
        fill={CREAM}
      />
      {mood === 'happy' ? (
        <g fill="var(--blush, #F2A07B)" opacity=".7">
          <ellipse cx="60" cy="101" rx="8" ry="5" />
          <ellipse cx="140" cy="101" rx="8" ry="5" />
        </g>
      ) : null}
      <Eyes mood={mood} />
      <path d={BROWS[mood]} fill="none" stroke={FUR_DARK} strokeWidth="4.4" strokeLinecap="round" />
      <Mouth mood={mood} />
      <path
        d="M100 88 C109 88 114 91 114 96 C114 103 105 108 100 108 C95 108 86 103 86 96 C86 91 91 88 100 88Z"
        fill={INK}
      />
      <ellipse cx="96" cy="93" rx="4" ry="2" fill="#fff" opacity=".55" />
    </g>
  )
}

/** The raised foreleg. The head covers the elbow. */
function SearchingLeg() {
  const path = 'M136 160 Q164 128 150 74'
  return (
    <>
      <path d={path} fill="none" stroke={FUR_DARK} strokeWidth="23" strokeLinecap="round" />
      <path d={path} fill="none" stroke={FUR} strokeWidth="19" strokeLinecap="round" />
    </>
  )
}

/** Paw held above the brow, looking for a town he cannot see. */
function SearchingPaw() {
  return (
    <g transform="rotate(14 134 62)">
      <rect
        x="110"
        y="51"
        width="48"
        height="21"
        rx="10.5"
        fill={FUR}
        stroke={FUR_DARK}
        strokeWidth="2.5"
      />
      <path d="M119 57 v6 M127 57 v6" stroke={FUR_DARK} strokeWidth="2.4" strokeLinecap="round" />
    </g>
  )
}

/** Keeps him company at night, and lights his chest. */
function Lantern() {
  return (
    <g>
      <circle cx="26" cy="190" r="26" fill="#FFE27A" opacity=".22" />
      <circle cx="26" cy="190" r="17" fill="#FFE27A" opacity=".3" />
      <path
        d="M17 178 Q17 166 26 166 Q35 166 35 178"
        fill="none"
        stroke="#6B4A1E"
        strokeWidth="3"
      />
      <rect x="14" y="176" width="24" height="6" rx="3" fill="#6B4A1E" />
      <rect x="16" y="182" width="20" height="24" rx="3" fill="#FFE27A" />
      <path d="M26 187 q7 8 0 15 q-7 -7 0 -15Z" fill="#F2793D" />
      <rect x="13" y="205" width="26" height="8" rx="3" fill="#6B4A1E" />
      <path d="M60 140 Q50 176 58 208 Q80 190 88 160Z" fill="#FFE27A" opacity=".2" />
    </g>
  )
}

/** Hot chocolate before the day starts. */
function Mug() {
  return (
    <g>
      <path
        className="scene-bob"
        d="M20 172 q-5 -7 0 -13 q5 -6 0 -12 M31 172 q-5 -7 0 -13 q5 -6 0 -12"
        fill="none"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
        opacity=".85"
      />
      <path d="M40 186 q13 0 11 11 q-2 8 -13 8" fill="none" stroke="#C9302C" strokeWidth="5" />
      <path d="M9 178 H42 L39 210 Q38 214 33 214 H18 Q13 214 12 210Z" fill="#E8503A" />
      <ellipse cx="25.5" cy="178" rx="16.5" ry="4.5" fill="#6B3F1E" />
      <path d="M11 192 H41 L40.4 199 H11.7Z" fill="#FFF1D6" />
    </g>
  )
}

/** A rattan sipa ball, for the hours when everyone is outside. */
function SipaBall() {
  return (
    <g>
      <circle cx="26" cy="194" r="20" fill="#E9B44C" />
      <path
        d="M8 186 Q26 176 44 186 M7 198 Q26 208 45 198 M17 177 Q10 194 19 212 M35 177 Q42 194 33 212"
        fill="none"
        stroke="#A86B1F"
        strokeWidth="4"
      />
      <path
        d="M14 183 Q20 177 27 177"
        fill="none"
        stroke="#FFF1D6"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </g>
  )
}

/** Somebody at home is looking for this slipper. */
function StolenSlipper() {
  return (
    <g transform="rotate(-12 26 200)">
      <path
        d="M2 204 Q2 194 14 194 Q24 196 34 193 Q50 191 51 202 Q51 212 38 212 Q26 210 14 213 Q2 213 2 204Z"
        fill="#2F7DE1"
      />
      <path d="M4 210 Q14 216 26 213 Q40 215 49 208" fill="none" stroke="#1C57A5" strokeWidth="3" />
      <path
        d="M44 201 Q32 186 20 196 M44 201 Q34 206 22 210"
        fill="none"
        stroke="#FFC93C"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
    </g>
  )
}

/** What he has beside him on an ordinary day. He has a life of his own up there. */
const COMPANIONS: Partial<Record<Sky, () => ReactElement>> = {
  morning: Mug,
  day: SipaBall,
  sunset: StolenSlipper,
  night: Lantern,
}

function SittingBantay({ mood }: { mood: BantayMood }) {
  return (
    <>
      <g className="bantay-tail">
        <path
          d={
            mood === 'lost'
              ? 'M138 200 C158 206 176 206 190 200'
              : 'M138 192 C176 194 192 162 178 142 C169 131 154 138 159 151'
          }
          fill="none"
          stroke={FUR}
          strokeWidth="16"
          strokeLinecap="round"
        />
        <path
          d={mood === 'lost' ? 'M178 204 L190 200' : 'M178 142 C169 131 154 138 159 151'}
          fill="none"
          stroke={CREAM}
          strokeWidth="16"
          strokeLinecap="round"
        />
      </g>
      <SittingBody />
      <Bandana />
      {mood === 'lost' ? <SearchingLeg /> : null}
      <g transform={mood === 'lost' ? 'rotate(-6 100 124)' : undefined}>
        <Head mood={mood} />
      </g>
      {mood === 'lost' ? <SearchingPaw /> : null}
    </>
  )
}

/** A concrete room with the light on, which is where No. 3 and up should find everyone. */
function Shelter() {
  return (
    <g>
      <path d="M10 20 H196 V216 H10Z" fill="#FFE3A3" />
      <path d="M10 196 H196 V216 H10Z" fill="#C9A66B" />
      {/* The side walls, one in shade, and the door left half open. */}
      <path d="M8 20 H24 V216 H8Z" fill="#A9B2B4" />
      <path d="M182 20 H198 V216 H182Z" fill="#7E898C" />
      <path d="M24 44 L46 54 V216 H24Z" fill="#8A5A33" />
      <path d="M24 44 L46 54 V60 L24 50Z" fill="#A8713F" />
      <circle cx="40" cy="138" r="3.4" fill="#FFD54A" />
      <path d="M0 2 H206 V24 H0Z" fill="#8D989B" />
      <path d="M0 18 H206 V24 H0Z" fill="#667174" />
    </g>
  )
}

function StandingBantay({
  mood,
  hasBag,
  wind,
}: {
  mood: BantayMood
  hasBag: boolean
  wind: number
}) {
  const isInside = wind >= 3
  const isWindy = wind === 2
  const isBraced = mood === 'alarm'
  return (
    <>
      {isInside ? <Shelter /> : null}
      <StandingBody isBraced={isBraced} hasBag={hasBag} />
      <g transform={isBraced ? 'translate(-20 10)' : 'translate(-20 0) rotate(-5 100 124)'}>
        {isWindy ? (
          <path
            d="M128 128 Q152 112 172 124 Q188 133 206 118 L203 140 Q184 150 166 141 Q150 134 132 146Z"
            fill="#0D7377"
          />
        ) : null}
        <Bandana />
        <Head mood={mood} isWindy={isWindy} />
      </g>
      {isBraced ? (
        <path
          d="M20 112 L8 105 M18 126 H4 M20 140 L8 147"
          stroke="#fff"
          strokeWidth="5"
          strokeLinecap="round"
        />
      ) : null}
    </>
  )
}

export function Bantay({
  mood,
  className = '',
  sky,
  hasBag = false,
}: {
  mood: BantayMood
  className?: string
  /** The time of day, which says what he has beside him. */
  sky?: Sky
  /** Shown on his back when he is standing. */
  hasBag?: boolean
}) {
  // He puts everything down when he is on duty, except the lantern he sees by.
  const Companion = sky && (mood === 'happy' || sky === 'night') ? COMPANIONS[sky] : undefined
  return (
    <svg
      viewBox="0 2 206 214"
      aria-hidden="true"
      data-mood={mood}
      className={`bantay bantay-${mood} ${sky === 'night' ? 'bantay-night' : ''} ${className}`}
    >
      {mood === 'happy' || mood === 'lost' ? (
        <>
          <SittingBantay mood={mood} />
          {Companion ? <Companion /> : null}
        </>
      ) : (
        <StandingBantay mood={mood} hasBag={hasBag} wind={levelOfSky(sky ?? '') ?? 0} />
      )}
    </svg>
  )
}
