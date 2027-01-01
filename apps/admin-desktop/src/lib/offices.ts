export type OfficeRole = 'provincial_superadmin' | 'municipal_admin' | 'agency_admin'

/** Somebody who may sign in to this app. */
export interface OfficeAccount {
  uid: string
  role: OfficeRole
  name: string
  email?: string
  phone?: string
  agencyId: string
  townId: string
  active: boolean
  paused: boolean
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

export function toOffice(uid: string, doc: Record<string, unknown>): OfficeAccount {
  const email = text(doc.email)
  const phone = text(doc.phone)
  // Accounts made by the setup script carry no status until it changes.
  const status = text(doc.status) || 'active'
  return {
    uid,
    role: doc.role as OfficeRole,
    name: text(doc.displayName) || email || 'No name',
    agencyId: text(doc.agencyId),
    townId: text(doc.municipalityId),
    active: status === 'active',
    paused: status === 'suspended',
    ...(email && { email }),
    ...(phone && { phone }),
  }
}
