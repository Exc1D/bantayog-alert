import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Dices, Wind } from 'lucide-react'
import { Bantay } from '@bantayog/shared-ui/bantay'
import { DIMMED, PALETTES, skyForHour, type Palette, type Sky } from '@bantayog/shared-ui/sky'
import { TOWN_VIEWS } from '@bantayog/shared-ui/town-views'
import { tick } from '../lib/alarm'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import { Ride } from './Ride'
import type { RideId } from './rides'
import styles from './Station.module.css'

/** back: a job ended a moment ago. */
export type StationMood = 'ready' | 'resting' | 'back' | 'checking' | 'trouble'

/** Before a shift these are worth a look. In between he says what a dog thinks. */
const CHECKS: Words[] = [
  'Is the radio charged?',
  'Is there fuel in the tank?',
  'Is your water bottle full?',
  'Do the flashlights work?',
  'Are your boots dry?',
  'Are the gloves and the rope in the truck?',
]
const THOUGHTS: Words[] = [
  'I found a slipper. It is mine now.',
  'Somebody has fried fish. I know it.',
  'Behind the ear, please.',
  'I would drive, but they never let me.',
  'I barked at a gecko today. I won.',
]

const DAY_MS = 86_400_000

function sentence(mood: StationMood, taps: number, now: number): Words | null {
  if (mood === 'back') return 'Good that you are back.'
  if (mood === 'resting') return 'Rest well. You earned it.'
  if (mood !== 'ready') return null
  const list = taps % 2 === 0 ? CHECKS : THOUGHTS
  return list[(Math.floor(now / DAY_MS) + Math.floor(taps / 2)) % list.length] ?? null
}

interface Props {
  mood: StationMood
  ride: RideId
  townId: string | undefined
  now: number
}

/**
 * The hours between calls are long, and this is the page they see then. It is their
 * own town and their own ride. The words below say what matters; this only agrees.
 */
export function Station({ mood, ride, townId, now }: Props) {
  const [taps, setTaps] = useState(0)
  const sky: Sky = mood === 'trouble' ? 'fog' : skyForHour(new Date(now).getHours())
  const says = sentence(mood, taps, now)
  return (
    <div className={styles.station} data-sky={sky}>
      <View sky={sky} townId={townId} />
      <Ride ride={ride} className={styles.ride} />
      <button
        type="button"
        className={styles.bantay}
        aria-label={t('Bantay, the dog of the station')}
        onClick={() => {
          setTaps(taps + 1)
          tick()
        }}
      >
        <Bantay
          key={taps}
          mood={mood === 'trouble' ? 'lost' : 'happy'}
          sky={sky}
          className={`${styles.dog ?? ''} ${taps > 0 ? (styles.hop ?? '') : ''}`}
        />
      </button>
      <div className={styles.top}>
        {says && (
          <p key={says} className={styles.bubble}>
            {t(says)}
          </p>
        )}
        <Offer mood={mood} />
      </div>
    </div>
  )
}

/** Right after a job nobody wants a game. A quiet minute, if they like. */
function Offer({ mood }: { mood: StationMood }) {
  const navigate = useNavigate()
  if (mood === 'trouble' || mood === 'checking') return null
  const isBack = mood === 'back'
  const Icon = isBack ? Wind : Dices
  return (
    <button
      type="button"
      className={isBack ? styles.rest : styles.play}
      onClick={() => void navigate(isBack ? '/after' : '/practice')}
    >
      <Icon size={24} aria-hidden="true" />
      {isBack ? t('Take a breath') : t('Practice')}
    </button>
  )
}

const STANDS = {
  hill: 'translate(208 226) scale(1.05)',
  horizon: 'translate(208 206) scale(2 1.1)',
  water: 'translate(208 218) scale(1.1)',
  pier: 'translate(208 222) scale(1.4)',
}

/** Behind the station: the same town as in the app of its people. */
function View({ sky, townId = '' }: { sky: Sky; townId: string | undefined }) {
  const palette = PALETTES[sky]
  const town = TOWN_VIEWS[townId]
  return (
    <svg
      viewBox="0 90 390 190"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      className={styles.view}
    >
      <rect y="-200" width="390" height="500" fill={palette.sky} />
      <circle cx="292" cy="140" r="58" fill={palette.glow} opacity=".6" />
      <circle cx="292" cy="140" r="24" fill={palette.orb} />
      <path
        d="M0 192 L52 150 L96 180 L150 142 L214 186 L262 160 L310 188 L390 164 V300 H0Z"
        fill={palette.far}
      />
      {!town?.isInland && <Sea palette={palette} />}
      <path d="M0 226 Q90 204 190 220 Q290 236 390 212 V300 H0Z" fill={palette.hill} />
      {town && (
        <g transform={STANDS[town.stands ?? 'hill']}>
          <g style={{ filter: DIMMED[sky] }}>
            <town.Landmark />
          </g>
        </g>
      )}
      <path d="M0 246 H390 V300 H0Z" fill="#4A545E" />
      <path d="M0 246 H390 v4 H0Z" fill="#8D979F" />
      <path d="M8 268 H390" stroke="#E9E2CF" strokeWidth="3" strokeDasharray="26 22" opacity=".7" />
    </svg>
  )
}

const Sea = ({ palette }: { palette: Palette }) => (
  <g>
    <rect y="188" width="390" height="60" fill={palette.sea} />
    <path
      d="M250 200 h26 M300 206 h32 M60 202 h24"
      stroke={palette.wave}
      strokeWidth="3"
      strokeLinecap="round"
    />
  </g>
)
