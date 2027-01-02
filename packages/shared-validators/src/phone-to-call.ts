import { z } from 'zod'

/** Camarines Norte. Nobody here says it when they give the number of their house. */
const OUR_AREA = '54'

// 0895 to 0898 are mobile numbers too. No area code begins with 89.
const MOBILE = /^\+63(?:9\d{9}|89[5-8]\d{7})$/
const LANDLINE = /^\+63(?!89)[2-8]\d{8}$/
/** A daughter abroad often hears of it first. */
const ABROAD = /^\+(?!63)[1-9]\d{7,14}$/

/** Any number that the office can call back, and not only the mobile numbers that get an SMS. */
export const phoneToCallSchema = z
  .string()
  .refine((phone) => [MOBILE, LANDLINE, ABROAD].some((kind) => kind.test(phone)))

export const isMobile = (phone: string): boolean => MOBILE.test(phone)

function withCountry(digits: string): string {
  if (digits.startsWith('+')) return digits
  // How a call to another country begins on many phones.
  if (digits.startsWith('00')) return `+${digits.slice(2)}`
  if (/^63\d{9,10}$/.test(digits)) return `+${digits}`
  if (digits.startsWith('0')) return `+63${digits.slice(1)}`
  if (/^[2-8]\d{6}$/.test(digits)) return `+63${OUR_AREA}${digits}`
  return `+63${digits}`
}

/** The way people say or write it, as the server keeps it. Null while it is not a whole number. */
export function toPhone(typed: string): string | null {
  const phone = phoneToCallSchema.safeParse(withCountry(typed.replace(/[\s().-]/g, '')))
  return phone.success ? phone.data : null
}

/** "+639171234567" the way people here write and read it out: "0917 123 4567" */
export function phoneText(phone: string): string {
  if (isMobile(phone)) return phone.replace(/^\+63(\d{3})(\d{3})(\d{4})$/, '0$1 $2 $3')
  // In threes from the end: a long row of digits cannot be read out.
  if (!LANDLINE.test(phone)) return phone.replace(/\B(?=(?:\d{3})+$)/g, ' ')
  return phone.startsWith('+632')
    ? phone.replace(/^\+632(\d{4})(\d{4})$/, '(02) $1-$2')
    : phone.replace(/^\+63(\d{2})(\d{3})(\d{4})$/, '(0$1) $2-$3')
}
