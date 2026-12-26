/** The number as Firebase wants it (+63…), however it was typed, or null when it is not a mobile. */
export function toSignInPhone(typed: string): string | null {
  const [, number] = /^(?:\+?63|0)?([89]\d{9})$/.exec(typed.replace(/[^+\d]/g, '')) ?? []
  return number ? `+63${number}` : null
}
