import {
  AlertTriangle,
  Building,
  Car,
  CloudLightning,
  Flame,
  HeartPulse,
  Mountain,
  ShieldAlert,
  Waves,
  Wind,
  type LucideIcon,
} from 'lucide-react'

const ICONS: Record<string, LucideIcon> = {
  flood: Waves,
  fire: Flame,
  earthquake: CloudLightning,
  typhoon: Wind,
  landslide: Mountain,
  storm_surge: Waves,
  medical: HeartPulse,
  accident: Car,
  structural: Building,
  security: ShieldAlert,
}

export const typeIcon = (type: string): LucideIcon => ICONS[type] ?? AlertTriangle
