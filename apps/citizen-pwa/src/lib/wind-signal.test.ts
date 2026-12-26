import { describe, expect, it } from 'vitest'
import { signalOf } from './wind-signal.js'

const read = (title: string, body = '') => signalOf({ title, body })

describe('signalOf', () => {
  it.each([
    ['Signal No. 3: Daet at karatig bayan', 3],
    ['TCWS Signal #5 over Vinzons', 5],
    ['Wind signal 2 in Labo', 2],
    ['Signal Blg. 4 sa Mercedes', 4],
    ['SIGNAL NO.1', 1],
  ])('reads %s', (title, level) => {
    expect(read(title)).toBe(level)
  })

  it('reads the body when the title names none', () => {
    expect(read('Typhoon Pepito', 'Signal No. 3 is up in Daet. Ferry trips are cancelled.')).toBe(3)
    expect(read('Typhoon Pepito', 'Classes resume. Signal No. 3 was lifted.')).toBeNull()
  })

  it('draws no storm from words that do not name one signal in effect', () => {
    expect(read('Signal No. 3 in Daet, Signal No. 2 in Labo')).toBeNull()
    expect(read('Signal No. 3 lifted in Daet')).toBeNull()
    expect(read('Inalis na ang Signal No. 2')).toBeNull()
    expect(read('Signal No. 30')).toBeNull()
    expect(read('No phone signal in 3 barangays')).toBeNull()
    expect(read('Flood warning', 'Stay away from the river.')).toBeNull()
  })

  it('believes the title over the body', () => {
    expect(read('Signal No. 2 in Daet', 'Upgraded from Signal No. 1 this morning.')).toBe(2)
  })
})
