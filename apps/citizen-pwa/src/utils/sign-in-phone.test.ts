import { describe, expect, it } from 'vitest'
import { toSignInPhone } from './sign-in-phone.js'

describe('toSignInPhone', () => {
  it.each(['0917 123 4567', '09171234567', '9171234567', '+63 917-123-4567', '639171234567'])(
    'understands %s',
    (typed) => {
      expect(toSignInPhone(typed)).toBe('+639171234567')
    },
  )

  it('knows the 08 numbers too', () => {
    expect(toSignInPhone('0895 123 4567')).toBe('+638951234567')
  })

  it.each(['', '+63', '0917 123', '(054) 721-1216', '091712345678'])('refuses "%s"', (typed) => {
    expect(toSignInPhone(typed)).toBeNull()
  })
})
