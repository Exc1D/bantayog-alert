import { expect, it } from 'vitest'
import { stepsAhead, writtenDown } from './radio'

const words = (status: string) => stepsAhead(status).map((one) => one.words)

it('offers only what is still ahead of the team', () => {
  expect(words('pending')).toEqual(['We are going', 'We are on the way', 'We are here'])
  expect(words('acknowledged')).toEqual(['We are on the way', 'We are here'])
  expect(words('en_route')).toEqual(['We are here'])
  expect(words('on_scene')).toEqual([])
})

it('reads back what was written, and what to do about it', () => {
  expect(writtenDown('Ana', { step: 'on_scene' })).toBe('Written down: Ana is at the scene.')
  expect(writtenDown('Ana', { step: 'resolved', summary: 'x' })).toBe('Written down: Ana is done.')
  expect(writtenDown('Ana', { needs: 'Police' })).toBe('Ana needs: Police. Send another team.')
})
