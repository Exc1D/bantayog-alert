export type AppSurface = 'citizen' | 'admin' | 'responder'

export interface MinAppVersionDoc {
  citizen: string
  admin: string
  responder: string
  updatedAt: number
}

export interface AlertDoc {
  id: string
  title: string
  /** What it is about, like "flood_advisory". */
  kind?: string
  body: string
  severity: 'info' | 'low' | 'medium' | 'high' | 'critical'
  publishedAt: number
  publishedBy: string
  /** Towns the alert covers. Absent on older alerts, which cover all of them. */
  municipalityIds?: string[]
  /** When the alert stops applying, if whoever issued it said so. */
  endsAt?: number
  /** Only once the office said that it is over: what people must know now, or ''. */
  overNote?: string
}

export interface UpdateUrlsDoc {
  citizen: string
  responder: string
  admin: string
}
