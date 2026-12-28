import { pinSchema, type DispatchLifeSafety, type Pin } from '@bantayog/shared-validators'

/** What it is and where, as the office sends it with a job or a question. */
export interface Incident {
  type: string
  severity: string
  town: string
  barangay: string
  landmark: string
  pin: Pin
  location?: { lat: number; lng: number }
}

export const text = (value: unknown) => (typeof value === 'string' ? value : '')
export const record = (value: unknown) => (value ?? {}) as Record<string, unknown>
/** The town form says "unknown" when the caller did not know. That is not a place. */
const place = (value: unknown) => (/^unknown$/i.test(text(value)) ? '' : text(value))

function toLocation(value: unknown): Incident['location'] {
  const { lat, lng } = record(value)
  return typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : undefined
}

/** Dispatches from before the pin was marked say it only through the caller. */
function toPin(value: unknown, people: DispatchLifeSafety | undefined): Pin {
  const pin = pinSchema.safeParse(value)
  if (pin.success) return pin.data
  return people?.reporterOnScene === false ? 'caller' : 'exact'
}

export function toIncident(value: unknown, people?: DispatchLifeSafety): Incident {
  const incident = record(value)
  const location = toLocation(incident.location)
  return {
    type: text(incident.reportType) || 'other',
    severity: text(incident.severity),
    town: place(incident.municipalityLabel),
    barangay: place(incident.barangayId),
    landmark: text(incident.landmark),
    pin: toPin(incident.pin, people),
    ...(location && { location }),
  }
}
