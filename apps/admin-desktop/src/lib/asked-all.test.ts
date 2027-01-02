import { expect, it } from 'vitest'
import { toAskedAll } from './asked-all'

it('offers to take a button back only while there is one to take back', () => {
  const at = 1
  const person = (more: object) =>
    toAskedAll({ r: { question: '', is: 'yes', at, byPhone: true, ...more } })?.people[0]
  expect(person({ last: { is: 'not_asked', at } })).toMatchObject({ canUndo: true })
  expect(person({})).not.toHaveProperty('canUndo')
})
