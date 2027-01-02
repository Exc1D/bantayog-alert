/**
 * Everything an office says in a warning besides its message: which barangays,
 * which road, from when until when, for whom. In one place, so that the office
 * reads exactly what every phone shows.
 */

type Language = 'en' | 'fil'

export interface WarningDetails {
  /** Names. Empty means the whole town. */
  barangays: string[]
  road?: string
  startsAt?: number
  endsAt?: number
  sectors: string[]
  /** When the office last changed it and told everybody again. */
  changedAt?: number
}

// DRAFT: the Filipino words have not yet been reviewed by a native speaker.
const SECTORS: Partial<Record<string, Record<Language, string>>> = {
  public_schools: { en: 'public schools', fil: 'pampublikong paaralan' },
  private_schools: { en: 'private schools', fil: 'pribadong paaralan' },
  government_offices: { en: 'government offices', fil: 'opisina ng gobyerno' },
  private_business: { en: 'private businesses', fil: 'pribadong negosyo' },
  healthcare: { en: 'hospitals and clinics', fil: 'ospital at klinika' },
  transportation: { en: 'transport', fil: 'transportasyon' },
}

const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((one): one is string => typeof one === 'string' && one !== '')
    : []
/** Further away than this, a date cannot be written, and the app would stop. */
const LAST_DATE = 8.64e15
const time = (value: unknown) =>
  typeof value === 'number' && Math.abs(value) <= LAST_DATE ? value : undefined

/** Reads them from the stored warning. What is missing or unreadable is left out. */
export function warningDetails(data: Record<string, unknown>): WarningDetails {
  const road = typeof data.roadName === 'string' ? data.roadName.trim() : ''
  const startsAt = time(data.effectiveFrom)
  const endsAt = time(data.effectiveUntil)
  const changedAt = time(data.changedAt)
  return {
    barangays: strings(data.affectedBarangayIds),
    sectors: strings(data.affectedSectors),
    ...(road && { road }),
    ...(startsAt !== undefined && { startsAt }),
    ...(endsAt !== undefined && { endsAt }),
    ...(changedAt !== undefined && { changedAt }),
  }
}

const HOUR = { hour: 'numeric', minute: '2-digit' } as const

function whenLine({ startsAt, endsAt }: WarningDetails, isEnglish: boolean): string | undefined {
  // "Lun" is not how anybody writes Lunes.
  const DAY = { weekday: isEnglish ? 'short' : 'long', month: 'short', day: 'numeric' } as const
  const format = (at: number, parts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(isEnglish ? 'en-PH' : 'fil-PH', {
      ...parts,
      timeZone: 'Asia/Manila',
    }).format(at)
  const full = (at: number) => format(at, { ...DAY, ...HOUR })
  const [from, until] = isEnglish ? ['From', 'until'] : ['Mula', 'hanggang']
  if (startsAt === undefined) {
    if (endsAt === undefined) return undefined
    return `${isEnglish ? 'Until' : 'Hanggang'} ${full(endsAt)}`
  }
  if (endsAt === undefined) return `${from} ${full(startsAt)}`
  const isOneDay = format(startsAt, DAY) === format(endsAt, DAY)
  return `${from} ${full(startsAt)} ${until} ${isOneDay ? format(endsAt, HOUR) : full(endsAt)}`
}

/** More than these do not fit in a title. Then it says how many, and a line names them. */
const MOST_NAMED = 3
const small = (words: string) => words.charAt(0).toLowerCase() + words.slice(1)

function headlineForThem(name: string, mine: string, language: Language): string {
  const [what, order] = name.split('. ')
  if (language === 'en') {
    if (!order) return `${name}: ${mine}, your barangay`
    return `${what ?? ''}. ${mine}, this is for you: ${small(order)}`
  }
  if (!order) return `${name}: sa ${mine}, ang barangay mo`
  return `${what ?? ''}. Taga-${mine}, para sa iyo ito: ${small(order)}`
}

/**
 * "Flood warning: only Lag-on, Bagasbas". In the title, and before any order, because a
 * small line under "Leave now" is read after people have left.
 */
export function warningHeadline(
  name: string,
  { barangays }: Pick<WarningDetails, 'barangays'>,
  language: Language,
  /** The barangay of whoever reads it, when they said so. */
  mine?: string,
): string {
  if (barangays.length === 0) return name
  if (mine && barangays.includes(mine)) return headlineForThem(name, mine, language)
  const names = barangays.join(', ')
  const number = `${String(barangays.length)} barangay`
  const isMany = barangays.length > MOST_NAMED
  const [what, order] = name.split('. ')
  if (language === 'en') {
    const only = isMany ? `${number}s` : names
    return order ? `${what ?? ''}. Only ${only}: ${small(order)}` : `${name}: only ${only}`
  }
  // "Umalis na: sa Gaboc" also reads as "go to Gaboc".
  if (order) {
    return `${what ?? ''}. Para lang sa ${isMany ? number : `mga taga-${names}`}: ${small(order)}`
  }
  return `${name}: ${isMany ? number : `sa ${names}`} lang`
}

/**
 * The lines under a warning's title. A line that has nothing to say, or only what
 * the title says already, is not there.
 */
export function warningLines(
  details: WarningDetails,
  language: Language,
): { where?: string; when?: string; who?: string } {
  const isEnglish = language === 'en'
  const { barangays, road, sectors } = details
  // The title says "only" already.
  const only = barangays.length > MOST_NAMED && barangays.join(', ')
  const where = [road, only].filter(Boolean).join('. ')
  const when = whenLine(details, isEnglish)
  const names = sectors.flatMap((id) => SECTORS[id]?.[language] ?? [])
  return {
    ...(where && { where }),
    ...(when && { when }),
    ...(names.length > 0 && { who: `${isEnglish ? 'For' : 'Para sa'} ${names.join(', ')}` }),
  }
}
