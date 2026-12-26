// Bantay, the dog who watches over the town. He is a second way to read the
// status, never the only one: the text beside him always says it in words.

export type BantayMood = 'happy' | 'alert' | 'alarm' | 'lost'

const FUR = '#E39A4C'
const FUR_DARK = '#C27A33'
const CREAM = '#FFF1D6'
const INK = '#2B1D14'
const TONGUE = '#F0718A'
const SUN_RAYS = [0, 45, 90, 135, 180, 225, 270, 315]

const EAR_TILT: Record<BantayMood, readonly [left: number, right: number]> = {
  happy: [0, 0],
  alert: [8, 8],
  alarm: [12, 12],
  lost: [-20, 6],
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

function Body() {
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

export function Bantay({ mood, className = '' }: { mood: BantayMood; className?: string }) {
  const [leftTilt, rightTilt] = EAR_TILT[mood]
  const earsUp = mood === 'alert' || mood === 'alarm'
  return (
    <svg
      viewBox="36 4 164 214"
      aria-hidden="true"
      data-mood={mood}
      className={`bantay bantay-${mood} ${className}`}
    >
      <g className="bantay-tail">
        <path
          d="M138 192 C176 194 192 162 178 142 C169 131 154 138 159 151"
          fill="none"
          stroke={FUR}
          strokeWidth="16"
          strokeLinecap="round"
        />
        <path
          d="M178 142 C169 131 154 138 159 151"
          fill="none"
          stroke={CREAM}
          strokeWidth="16"
          strokeLinecap="round"
        />
      </g>
      <Body />
      <Bandana />
      <g transform={mood === 'lost' ? 'rotate(-9 100 124)' : undefined}>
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
          <ellipse cx="60" cy="101" rx="8" ry="5" fill="#F2A07B" opacity=".7" />
          <ellipse cx="140" cy="101" rx="8" ry="5" fill="#F2A07B" opacity=".7" />
          <Eyes mood={mood} />
          <path
            d={BROWS[mood]}
            fill="none"
            stroke={FUR_DARK}
            strokeWidth="4.4"
            strokeLinecap="round"
          />
          <Mouth mood={mood} />
          <path
            d="M100 88 C109 88 114 91 114 96 C114 103 105 108 100 108 C95 108 86 103 86 96 C86 91 91 88 100 88Z"
            fill={INK}
          />
          <ellipse cx="96" cy="93" rx="4" ry="2" fill="#fff" opacity=".55" />
        </g>
      </g>
    </svg>
  )
}
