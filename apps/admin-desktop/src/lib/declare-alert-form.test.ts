import { describe, expect, it } from 'vitest'
import {
  buildDeclareAlertPayload,
  defaultSectorsForHazardType,
  validateDeclareAlertForm,
} from './declare-alert-form'

describe('declare alert form policy', () => {
  it('defaults class suspension sectors to schools', () => {
    expect(Array.from(defaultSectorsForHazardType('class_suspension'))).toEqual([
      'public_schools',
      'private_schools',
    ])
  })

  it('refuses an end that has passed already', () => {
    const values = {
      ...{ hazardType: 'flood_advisory', message: 'The river rises.', roadName: '' },
      ...{ selectedMunicipalityIds: new Set(['daet']), effectiveFrom: '' },
      effectiveUntil: '2026-06-06T11:00',
    }
    const at = (time: string) => Date.parse(`2026-06-06T${time}+08:00`)
    expect(validateDeclareAlertForm(values, at('14:00'))).toEqual({
      effectiveUntil: 'It must end later than now',
    })
    expect(validateDeclareAlertForm(values, at('10:00'))).toEqual({})
  })

  it('validates required fields and ordered effective period', () => {
    expect(
      validateDeclareAlertForm(
        {
          hazardType: 'class_suspension',
          selectedMunicipalityIds: new Set(['daet']),
          message: 'Classes are suspended.',
          effectiveFrom: '2026-06-06T10:00',
          effectiveUntil: '2026-06-06T09:00',
          roadName: '',
        },
        0,
      ),
    ).toEqual({
      effectiveUntil: 'It must end after it starts',
    })
  })

  it('builds a trimmed callable payload and omits empty optional fields', () => {
    expect(
      buildDeclareAlertPayload({
        hazardType: 'flood_advisory',
        selectedMunicipalityIds: new Set(['daet']),
        message: '  Floodwaters are rising.  ',
        effectiveFrom: '',
        effectiveUntil: '',
        expectedResolutionAt: '',
        selectedSectors: new Set(),
        selectedBarangayIds: new Set(),
        roadName: '  ',
        reportId: undefined,
      }),
    ).toEqual({
      hazardType: 'flood_advisory',
      affectedMunicipalityIds: ['daet'],
      message: 'Floodwaters are rising.',
    })
  })
})
