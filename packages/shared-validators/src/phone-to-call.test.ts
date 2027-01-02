import { expect, it } from 'vitest'
import { isMobile, phoneText, toPhone } from './phone-to-call.js'

it.each([
  ['0917 123 4567', '+639171234567', '0917 123 4567'],
  ['917-123-4567', '+639171234567', '0917 123 4567'],
  ['+63 917 123 4567', '+639171234567', '0917 123 4567'],
  ['63 917 123 4567', '+639171234567', '0917 123 4567'],
  ['0895 123 4567', '+638951234567', '0895 123 4567'],
  ['(054) 721-1216', '+63547211216', '(054) 721-1216'],
  ['721 1216', '+63547211216', '(054) 721-1216'],
  ['02 8123 4567', '+63281234567', '(02) 8123-4567'],
  ['+971 50 123 4567', '+971501234567', '+971 501 234 567'],
  ['00971 50 123 4567', '+971501234567', '+971 501 234 567'],
])('understands %s', (typed, kept, read) => {
  expect(toPhone(typed)).toBe(kept)
  expect(toPhone(kept)).toBe(kept)
  expect(phoneText(kept)).toBe(read)
})

it.each(['', '911', '0917', '0917 123 456', '0895 123 456', '917123', '0917 123 45678', 'Ana'])(
  'does not take "%s" for a whole number',
  (typed) => {
    expect(toPhone(typed)).toBeNull()
  },
)

it('never takes a mobile number for another one while it is typed', () => {
  for (const whole of ['09171234567', '08951234567', '+639171234567', '9171234567']) {
    for (let n = 1; n < whole.length; n += 1) expect(toPhone(whole.slice(0, n))).toBeNull()
  }
})

it('knows which numbers are mobile', () => {
  expect(['+639171234567', '+638951234567'].every(isMobile)).toBe(true)
  expect(['+63547211216', '+971501234567'].some(isMobile)).toBe(false)
})
