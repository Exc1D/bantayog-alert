import {
  CheckCircle2,
  CloudDrizzle,
  CloudRainWind,
  HelpCircle,
  LifeBuoy,
  TrafficCone,
  Waves,
  Wind,
  Zap,
} from 'lucide-react'
import type { SituationCondition, SituationHazardType } from '../../services/situation-updates.js'
import type { StatusIcon } from '../../utils/status-registry.js'
import type { MessageKey } from '../../utils/translations.js'

interface ConditionPresentation {
  labelKey: MessageKey
  icon: StatusIcon
  color: string
  /** The post's hazard, so nobody is asked the same thing twice. */
  hazardType: SituationHazardType
}

/** What a neighbor can say about their area, in the order the tiles show. */
export const CONDITIONS: Record<SituationCondition, ConditionPresentation> = {
  flooding: {
    labelKey: 'condition.flooding',
    icon: Waves,
    color: '#2476D8',
    hazardType: 'flood',
  },
  heavy_rain: {
    labelKey: 'condition.heavy_rain',
    icon: CloudRainWind,
    color: '#1C5FA8',
    hazardType: 'other',
  },
  strong_wind: {
    labelKey: 'condition.strong_wind',
    icon: Wind,
    color: '#6A4FD0',
    hazardType: 'other',
  },
  blocked_road: {
    labelKey: 'condition.blocked_road',
    icon: TrafficCone,
    color: '#B5501B',
    hazardType: 'road_blocked',
  },
  power_outage: {
    labelKey: 'condition.power_outage',
    icon: Zap,
    color: '#B0700A',
    hazardType: 'power_outage',
  },
  light_rain: {
    labelKey: 'condition.light_rain',
    icon: CloudDrizzle,
    color: '#50697C',
    hazardType: 'other',
  },
  safe: {
    labelKey: 'condition.safe',
    icon: CheckCircle2,
    color: '#1E7B34',
    hazardType: 'other',
  },
  needs_help: {
    labelKey: 'condition.needs_help',
    icon: LifeBuoy,
    color: '#C21F1F',
    hazardType: 'other',
  },
  other: {
    labelKey: 'condition.other',
    icon: HelpCircle,
    color: '#0D7D73',
    hazardType: 'other',
  },
}

export const CONDITION_ORDER = Object.keys(CONDITIONS) as SituationCondition[]

/** Weather and trouble a neighbor should look up for; not "safe" or a drizzle. */
export function isTrouble(condition: SituationCondition): boolean {
  return condition !== 'safe' && condition !== 'light_rain' && condition !== 'other'
}
