import { expect, it } from 'vitest'
import { isEmergencyWarning, warningDanger, warningName } from './warnings'

it('treats an order to leave as the worst there is', () => {
  for (const kind of ['evacuation_order', 'tsunami_warning', 'storm_surge_warning']) {
    expect(warningDanger(kind)).toBe('critical')
  }
  expect(isEmergencyWarning('flood_advisory')).toBe(true)
  expect(isEmergencyWarning('class_suspension')).toBe(false)
})

it('never plays down a kind it does not know', () => {
  expect(warningDanger('meteor')).toBe('medium')
  expect(warningName('meteor', 'en')).toBe('Official warning')
  expect(warningName('meteor', 'fil')).toBe('Opisyal na babala')
})
