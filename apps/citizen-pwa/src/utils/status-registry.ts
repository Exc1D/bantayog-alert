import {
  AlertTriangle,
  Bell,
  BrickWall,
  Car,
  CheckCircle2,
  CircleX,
  CloudUpload,
  Flame,
  HeartPulse,
  HelpCircle,
  Info,
  MapPin,
  UsersRound,
  MountainSnow,
  Radio,
  Search,
  ShieldAlert,
  TrafficCone,
  Waves,
  Wind,
  Zap,
} from 'lucide-react'
import type { ComponentType } from 'react'
import { translate, type MessageKey } from './translations.js'

export type StatusIcon = ComponentType<{ size?: number; className?: string }>

export interface StatusPresentation {
  colorToken: string
  icon: StatusIcon
  /** Translate this for any screen that follows the chosen language. */
  labelKey: MessageKey
  /** English label, for screens not yet translated. */
  label: string
}

export interface SeverityPresentation extends StatusPresentation {
  fg: string
  bg: string
  dotHex: string
}

// Entries name their text by key only, so English lives in one place.
type StatusEntry = Omit<StatusPresentation, 'label'>
type SeverityEntry = Omit<SeverityPresentation, 'label'>

function withEnglishLabel<T extends { labelKey: MessageKey }>(entry: T): T & { label: string } {
  return { ...entry, label: translate('en', entry.labelKey) }
}

const severity: Record<string, SeverityEntry> = {
  critical: {
    colorToken: 'var(--color-severity-critical-fg)',
    fg: 'var(--color-severity-critical-fg)',
    bg: 'var(--color-severity-critical-bg)',
    dotHex: '#dc2626',
    icon: ShieldAlert,
    labelKey: 'severity.critical',
  },
  high: {
    colorToken: 'var(--color-severity-high-fg)',
    fg: 'var(--color-severity-high-fg)',
    bg: 'var(--color-severity-high-bg)',
    dotHex: '#dc2626',
    icon: AlertTriangle,
    labelKey: 'severity.high',
  },
  medium: {
    colorToken: 'var(--color-severity-medium-fg)',
    fg: 'var(--color-severity-medium-fg)',
    bg: 'var(--color-severity-medium-bg)',
    dotHex: '#a73400',
    icon: Bell,
    labelKey: 'severity.medium',
  },
  low: {
    colorToken: 'var(--color-severity-low-fg)',
    fg: 'var(--color-severity-low-fg)',
    bg: 'var(--color-severity-low-bg)',
    dotHex: '#414849',
    icon: Info,
    labelKey: 'severity.low',
  },
}

const operationalStage: Record<string, StatusEntry> = {
  saved: { colorToken: 'var(--surface-600)', icon: CloudUpload, labelKey: 'stage.saved' },
  received: { colorToken: 'var(--brand-600)', icon: Radio, labelKey: 'stage.received' },
  being_reviewed: {
    colorToken: 'var(--warning-500)',
    icon: Search,
    labelKey: 'stage.being_reviewed',
  },
  response_coordinated: {
    colorToken: 'var(--success-500)',
    icon: MapPin,
    labelKey: 'stage.response_coordinated',
  },
  addressed: { colorToken: 'var(--success-500)', icon: CheckCircle2, labelKey: 'stage.addressed' },
  not_accepted: { colorToken: 'var(--danger-500)', icon: CircleX, labelKey: 'stage.not_accepted' },
}

// One colour per hazard on every screen, dark enough for a white icon on top.
// How serious it is goes in the severity label, never in these.
const hazardType: Record<string, StatusEntry> = {
  fire: { colorToken: '#EE5A24', icon: Flame, labelKey: 'hazardType.fire' },
  flood: { colorToken: '#2476D8', icon: Waves, labelKey: 'hazardType.flood' },
  earthquake: {
    colorToken: '#8A6D1F',
    icon: AlertTriangle,
    labelKey: 'hazardType.earthquake',
  },
  typhoon: { colorToken: '#6A4FD0', icon: Wind, labelKey: 'hazardType.typhoon' },
  landslide: {
    colorToken: '#96612F',
    icon: MountainSnow,
    labelKey: 'hazardType.landslide',
  },
  storm_surge: { colorToken: '#1C5FA8', icon: Waves, labelKey: 'hazardType.storm_surge' },
  medical: { colorToken: '#C21F1F', icon: HeartPulse, labelKey: 'hazardType.medical' },
  accident: { colorToken: '#C77700', icon: Car, labelKey: 'hazardType.accident' },
  structural: {
    colorToken: '#50697C',
    icon: BrickWall,
    labelKey: 'hazardType.structural',
  },
  security: { colorToken: '#7A2E5D', icon: ShieldAlert, labelKey: 'hazardType.security' },
  public_disturbance: {
    colorToken: '#C4397F',
    icon: UsersRound,
    labelKey: 'hazardType.public_disturbance',
  },
  power_outage: {
    colorToken: '#B0700A',
    icon: Zap,
    labelKey: 'hazardType.power_outage',
  },
  road_blocked: {
    colorToken: '#B5501B',
    icon: TrafficCone,
    labelKey: 'hazardType.road_blocked',
  },
  other: { colorToken: '#0D7D73', icon: HelpCircle, labelKey: 'hazardType.other' },
}

const freshness: Record<string, StatusEntry> = {
  current: { colorToken: 'var(--success-500)', icon: Radio, labelKey: 'freshness.current' },
  stale: { colorToken: 'var(--warning-500)', icon: AlertTriangle, labelKey: 'freshness.stale' },
  unavailable: {
    colorToken: 'var(--surface-600)',
    icon: CircleX,
    labelKey: 'freshness.unavailable',
  },
  empty_confirmed: {
    colorToken: 'var(--brand-600)',
    icon: CheckCircle2,
    labelKey: 'freshness.empty_confirmed',
  },
}

const DEFAULT_SEVERITY: SeverityEntry = {
  colorToken: 'var(--color-severity-low-fg)',
  fg: 'var(--color-severity-low-fg)',
  bg: 'var(--color-severity-low-bg)',
  dotHex: '#414849',
  icon: Info,
  labelKey: 'severity.info',
}

const DEFAULT_STATUS: StatusEntry = {
  colorToken: 'var(--surface-600)',
  icon: HelpCircle,
  labelKey: 'status.unavailable',
}

export function getSeverityPresentation(value: string): SeverityPresentation {
  return withEnglishLabel(severity[value] ?? DEFAULT_SEVERITY)
}

export function getOperationalStagePresentation(value: string): StatusPresentation {
  return withEnglishLabel(operationalStage[value] ?? DEFAULT_STATUS)
}

export function getHazardTypePresentation(value: string): StatusPresentation {
  return withEnglishLabel(hazardType[value] ?? DEFAULT_STATUS)
}

export function getFreshnessPresentation(value: string): StatusPresentation {
  return withEnglishLabel(freshness[value] ?? DEFAULT_STATUS)
}
