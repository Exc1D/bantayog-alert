import { describe, expect, it } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import type { DispatchDoc } from '@bantayog/shared-validators'
import { PlaceNote } from './PlaceNote'

const incident = {
  reportType: 'fire',
  severity: 'high',
  municipalityLabel: 'Daet',
  barangayId: 'Bagasbas',
}
const show = (dispatch: Pick<DispatchDoc, 'incident' | 'lifeSafety'>) =>
  render(<PlaceNote dispatch={dispatch} />)

describe('PlaceNote', () => {
  it('warns when the pin is the caller, and gives the landmark', () => {
    show({ incident: { ...incident, pin: 'caller', landmark: 'Tapat ng Shell' } })
    const note = screen.getByRole('alert', { name: 'Where to go' })
    expect(note).toHaveTextContent('The map pin may be wrong. It shows where the caller is')
    expect(note).toHaveTextContent('Near: Tapat ng Shell')
  })

  it('warns when the callers mean different places', () => {
    show({ incident: { ...incident, pin: 'disputed' } })
    expect(screen.getByRole('alert')).toHaveTextContent('The callers mean different places.')
  })

  it('warns when the pin is only the town', () => {
    show({ incident: { ...incident, pin: 'town' } })
    expect(screen.getByRole('alert')).toHaveTextContent('only the middle of the town')
  })

  it('stops warning once the office has set the place, but keeps the landmark', () => {
    show({
      incident: { ...incident, pin: 'exact', landmark: 'Likod ng simbahan' },
      lifeSafety: { trapped: true, injured: false, reporterOnScene: false },
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByLabelText('Where to go')).toHaveTextContent('Near: Likod ng simbahan')
  })

  it('still warns on a dispatch made before the pin was marked', () => {
    show({ incident, lifeSafety: { trapped: true, injured: false, reporterOnScene: false } })
    expect(screen.getByRole('alert')).toHaveTextContent('The map pin may be wrong')
  })

  it('says nothing when there is nothing to add', () => {
    const { container } = show({ incident })
    expect(container).toBeEmptyDOMElement()
  })
})
