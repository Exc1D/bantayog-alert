import {
  Waves,
  MountainSnow,
  Flame,
  Wind,
  BrickWall,
  Car,
  HeartPulse,
  ShieldAlert,
  AlertTriangle,
  Zap,
  Megaphone,
  HelpCircle,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { getSeverityStyle } from './useSeverityStyle.js'
import { translate, type MessageKey } from './translations.js'

export const INCIDENT_TYPES = [
  'fire',
  'flood',
  'earthquake',
  'typhoon',
  'landslide',
  'storm_surge',
  'medical',
  'accident',
  'structural',
  'security',
  'public_disturbance',
  'power_outage',
  'other',
] as const

export type IncidentType = (typeof INCIDENT_TYPES)[number]

const ICON_MAP: Record<IncidentType, (size: number) => ReactNode> = {
  flood: (s) => <Waves size={s} />,
  landslide: (s) => <MountainSnow size={s} />,
  fire: (s) => <Flame size={s} />,
  typhoon: (s) => <Wind size={s} />,
  storm_surge: (s) => <Waves size={s} />,
  structural: (s) => <BrickWall size={s} />,
  accident: (s) => <Car size={s} />,
  medical: (s) => <HeartPulse size={s} />,
  security: (s) => <ShieldAlert size={s} />,
  earthquake: (s) => <AlertTriangle size={s} />,
  public_disturbance: (s) => <Megaphone size={s} />,
  power_outage: (s) => <Zap size={s} />,
  other: (s) => <HelpCircle size={s} />,
}

const LABEL_MAP: Record<IncidentType, string> = {
  fire: 'Fire',
  flood: 'Flood',
  earthquake: 'Earthquake',
  typhoon: 'Typhoon',
  landslide: 'Landslide',
  storm_surge: 'Storm Surge',
  medical: 'Medical',
  accident: 'Accidents/Rescue',
  structural: 'Damages',
  security: 'Security',
  public_disturbance: 'Public Disturbance',
  power_outage: 'Power Outage',
  other: 'Others',
}

export function incidentIcon(type: string, size = 16): ReactNode {
  if (type in ICON_MAP) return ICON_MAP[type as IncidentType](size)
  return <HelpCircle size={size} />
}

export function incidentLabel(type: string): string {
  if (type in LABEL_MAP) return LABEL_MAP[type as IncidentType]
  return type.replace(/_/g, ' ')
}

const STATUS_META: Record<string, { labelKey: MessageKey; bg: string; color: string }> = {
  queued: { labelKey: 'reportStatus.sending', bg: 'bg-surface-200', color: 'text-surface-600' },
  draft_inbox: {
    labelKey: 'reportStatus.sending',
    bg: 'bg-surface-200',
    color: 'text-surface-600',
  },
  new: { labelKey: 'reportStatus.received', bg: 'bg-brand-100', color: 'text-brand-600' },
  awaiting_verify: {
    labelKey: 'reportStatus.underReview',
    bg: 'bg-warning-400/20',
    color: 'text-warning-500',
  },
  verified: { labelKey: 'reportStatus.verified', bg: 'bg-brand-100', color: 'text-brand-600' },
  assigned: {
    labelKey: 'reportStatus.helpOnTheWay',
    bg: 'bg-success-400/20',
    color: 'text-success-500',
  },
  acknowledged: {
    labelKey: 'reportStatus.helpOnTheWay',
    bg: 'bg-success-400/20',
    color: 'text-success-500',
  },
  en_route: {
    labelKey: 'reportStatus.enRoute',
    bg: 'bg-success-400/20',
    color: 'text-success-500',
  },
  on_scene: {
    labelKey: 'reportStatus.onScene',
    bg: 'bg-success-400/20',
    color: 'text-success-500',
  },
  resolved: {
    labelKey: 'reportStatus.resolved',
    bg: 'bg-success-400/20',
    color: 'text-success-500',
  },
  closed: { labelKey: 'reportStatus.resolved', bg: 'bg-success-400/20', color: 'text-success-500' },
  reopened: { labelKey: 'reportStatus.reopened', bg: 'bg-brand-100', color: 'text-brand-600' },
  rejected: {
    labelKey: 'reportStatus.notAccepted',
    bg: 'bg-danger-400/20',
    color: 'text-danger-500',
  },
  cancelled: {
    labelKey: 'reportStatus.cancelled',
    bg: 'bg-surface-200',
    color: 'text-surface-600',
  },
  cancelled_false_report: {
    labelKey: 'reportStatus.cancelled',
    bg: 'bg-surface-200',
    color: 'text-surface-600',
  },
  merged_as_duplicate: {
    labelKey: 'reportStatus.merged',
    bg: 'bg-surface-200',
    color: 'text-surface-600',
  },
}

/**
 * Public status chip. labelKey is for translated screens; label is the
 * English text for screens not translated yet. An unknown status has no
 * key: it falls back to 'status.unavailable', with its raw name as label.
 */
export function statusMeta(status: string): {
  label: string
  labelKey: MessageKey
  bg: string
  color: string
} {
  const meta = STATUS_META[status]
  if (meta) return { ...meta, label: translate('en', meta.labelKey) }
  return {
    label: status.replace(/_/g, ' '),
    labelKey: 'status.unavailable',
    bg: 'bg-surface-200',
    color: 'text-surface-600',
  }
}

export function severityDotColor(severity: string): string {
  return getSeverityStyle(severity).dotHex
}
