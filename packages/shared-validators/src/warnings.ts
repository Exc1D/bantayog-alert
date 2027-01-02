/**
 * Every kind of warning an office can send, in one place: what it is called on a
 * phone, and how the phone treats it. "critical" and "high" open the emergency
 * screens of the citizen app: what to do now, where to go, whom to call.
 */

type Danger = 'info' | 'low' | 'medium' | 'high' | 'critical'

export const WARNING_KINDS = [
  // Legacy values remain accepted for older callers.
  'flood',
  'landslide',
  'earthquake',
  'fire',
  'typhoon',
  'storm_surge',
  'volcanic_eruption',
  'tsunami',
  'drought',
  'security',
  'health',
  'infrastructure',
  'other',
  'tropical_cyclone',
  'heavy_rainfall_warning',
  'thunderstorm_advisory',
  'flood_advisory',
  'storm_surge_warning',
  'gale_warning',
  'heat_index_warning',
  'cold_surge_advisory',
  'tsunami_warning',
  'scheduled_power_interruption',
  'emergency_power_interruption',
  'water_service_interruption',
  'road_closure',
  'bridge_closure',
  'telecommunication_outage',
  'structural_damage',
  'class_suspension',
  'work_suspension',
  'transport_suspension',
  'curfew',
  'state_of_calamity',
  'preemptive_evacuation',
  'evacuation_order',
  'security_incident',
  'crime_alert',
  'health_advisory',
  'disease_outbreak',
] as const
export type WarningKind = (typeof WARNING_KINDS)[number]

const warning = (danger: Danger, en: string, fil: string) => ({ danger, en, fil })

// DRAFT: the Filipino names have not yet been reviewed by a native speaker.
const WARNINGS: Record<WarningKind, ReturnType<typeof warning>> = {
  evacuation_order: warning(
    'critical',
    'Evacuation order. Leave now',
    'Utos na lumikas. Umalis na',
  ),
  tsunami: warning('critical', 'Tsunami warning', 'Babala sa tsunami'),
  tsunami_warning: warning('critical', 'Tsunami warning', 'Babala sa tsunami'),
  storm_surge: warning('critical', 'Storm surge warning', 'Babala sa daluyong'),
  storm_surge_warning: warning('critical', 'Storm surge warning', 'Babala sa daluyong'),
  volcanic_eruption: warning('critical', 'Volcanic eruption', 'Pagputok ng bulkan'),

  preemptive_evacuation: warning('high', 'Early evacuation', 'Maagang paglikas'),
  typhoon: warning('high', 'Typhoon warning', 'Babala sa bagyo'),
  tropical_cyclone: warning('high', 'Typhoon warning', 'Babala sa bagyo'),
  flood: warning('high', 'Flood warning', 'Babala sa baha'),
  flood_advisory: warning('high', 'Flood warning', 'Babala sa baha'),
  landslide: warning('high', 'Landslide warning', 'Babala sa pagguho ng lupa'),
  earthquake: warning('high', 'Earthquake', 'Lindol'),
  fire: warning('high', 'Fire', 'Sunog'),
  security: warning('high', 'Security warning', 'Babala sa seguridad'),
  security_incident: warning('high', 'Security warning', 'Babala sa seguridad'),
  state_of_calamity: warning('high', 'State of calamity', 'State of calamity'),

  heavy_rainfall_warning: warning('medium', 'Heavy rain warning', 'Babala sa malakas na ulan'),
  thunderstorm_advisory: warning('medium', 'Thunderstorm', 'Kulog at kidlat'),
  gale_warning: warning('medium', 'Strong wind at sea', 'Malakas na hangin sa dagat'),
  heat_index_warning: warning('medium', 'Dangerous heat', 'Mapanganib na init'),
  structural_damage: warning('medium', 'Damaged building', 'Sirang gusali'),
  infrastructure: warning('medium', 'Damaged road or building', 'Sirang daan o gusali'),
  bridge_closure: warning('medium', 'Bridge closed', 'Sarado ang tulay'),
  road_closure: warning('medium', 'Road closed', 'Sarado ang daan'),
  curfew: warning('medium', 'Curfew', 'Curfew'),
  crime_alert: warning('medium', 'Crime alert', 'Babala sa krimen'),
  disease_outbreak: warning('medium', 'Disease outbreak', 'Pagkalat ng sakit'),
  other: warning('medium', 'Official warning', 'Opisyal na babala'),

  emergency_power_interruption: warning('low', 'No electricity', 'Walang kuryente'),
  telecommunication_outage: warning('low', 'No phone or internet signal', 'Walang signal'),
  water_service_interruption: warning('low', 'No water', 'Walang tubig'),
  cold_surge_advisory: warning('low', 'Cold weather', 'Malamig na panahon'),
  drought: warning('low', 'Drought', 'Tagtuyot'),
  health: warning('low', 'Health advisory', 'Paalala sa kalusugan'),
  health_advisory: warning('low', 'Health advisory', 'Paalala sa kalusugan'),

  scheduled_power_interruption: warning(
    'info',
    'Planned power interruption',
    'Nakatakdang pagkawala ng kuryente',
  ),
  class_suspension: warning('info', 'No classes', 'Walang pasok sa eskuwela'),
  work_suspension: warning('info', 'No work', 'Walang pasok sa trabaho'),
  transport_suspension: warning('info', 'No trips', 'Walang biyahe'),
}

/** A kind we do not know may be serious: it is never called "for your information". */
const aboutWarning = (kind: string) =>
  (WARNINGS as Partial<typeof WARNINGS>)[kind as WarningKind] ?? WARNINGS.other

export const warningDanger = (kind: string): Danger => aboutWarning(kind).danger
const BY_DANGER: Danger[] = ['critical', 'high', 'medium', 'low', 'info']
/** The most dangerous first. */
export const byWarningDanger = (a: string, b: string): number =>
  BY_DANGER.indexOf(warningDanger(a)) - BY_DANGER.indexOf(warningDanger(b))
export const warningName = (kind: string, language: 'en' | 'fil'): string =>
  aboutWarning(kind)[language]
/** Whether the citizen app shows it as an emergency. */
export const isEmergencyWarning = (kind: string): boolean =>
  warningDanger(kind) === 'critical' || warningDanger(kind) === 'high'
