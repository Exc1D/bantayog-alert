import { isMobile, toPhone, type Skill } from '@bantayog/shared-validators'

/** What an office fills in about somebody, as typed. */
export interface PersonForm {
  name: string
  email: string
  mobile: string
  agencyId: string
  townId: string
  /** Only for a responder. */
  skills?: Skill[]
}

export type Needs = Record<'agency' | 'town', boolean>

/** Our own people are called out of sleep: it has to be the phone that they carry. */
function toMobile(typed: string): string | null {
  const phone = toPhone(typed)
  return phone && isMobile(phone) ? phone : null
}

const isEmail = (typed: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed.trim())

/** `before`: what was never filled in does not stand in the way of another change. */
export function whatIsMissing(
  form: PersonForm,
  needs: Needs,
  before?: PersonForm,
): string | undefined {
  const isLeftEmpty = (field: 'email' | 'mobile') =>
    before?.[field] === '' && form[field].trim() === ''
  if (form.name.trim() === '') return 'Write their full name.'
  if (!isLeftEmpty('email') && !isEmail(form.email)) {
    return 'Write their email. They sign in with it.'
  }
  if (!isLeftEmpty('mobile') && toMobile(form.mobile) === null)
    return 'Write an 11-digit mobile number, like 0917 123 4567.'
  if (needs.agency && form.agencyId === '') return 'Choose their agency.'
  return needs.town && form.townId === '' ? 'Choose the town they work in.' : undefined
}

/** What the server is told about a new person. Only complete forms get here. */
export const details = (form: PersonForm) => ({
  displayName: form.name.trim(),
  email: form.email.trim().toLowerCase(),
  phone: toMobile(form.mobile) ?? '',
  ...(form.agencyId && { agencyId: form.agencyId }),
  ...(form.townId && { municipalityId: form.townId }),
  ...(form.skills && { specializations: form.skills }),
})

type Details = Partial<ReturnType<typeof details>>

/** Only what is different now, so nobody is signed out for nothing. */
export function changes(before: PersonForm, after: PersonForm): Details {
  const was: Record<string, unknown> = details(before)
  return Object.fromEntries(
    Object.entries(details(after)).filter(([key, value]) => String(was[key]) !== String(value)),
  )
}

/** These open other data or another sign-in, so the person has to sign in again. */
export const signsOut = (changed: Details) =>
  Boolean(changed.email ?? changed.agencyId ?? changed.municipalityId)
