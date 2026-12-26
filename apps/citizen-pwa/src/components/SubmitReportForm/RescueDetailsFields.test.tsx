import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { RescueDetailsFields } from './RescueDetailsFields'

function renderFields(value: Parameters<typeof RescueDetailsFields>[0]['value']) {
  const onChange = vi.fn()
  render(<RescueDetailsFields value={value} onChange={onChange} />)
  return onChange
}

describe('RescueDetailsFields', () => {
  // An unsure reporter must be able to go back to "not answered".
  it('takes an answer back when it is tapped again', () => {
    const onChange = renderFields({
      peopleNeedingHelp: 1,
      peoplePosition: 'roof',
      vulnerableGroups: ['child'],
    })
    fireEvent.click(screen.getByRole('button', { name: 'On the roof' }))
    expect(onChange).toHaveBeenLastCalledWith({
      peopleNeedingHelp: 1,
      vulnerableGroups: ['child'],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Child or infant' }))
    expect(onChange).toHaveBeenLastCalledWith({ peopleNeedingHelp: 1, peoplePosition: 'roof' })
    fireEvent.click(screen.getByRole('button', { name: 'Fewer people' }))
    expect(onChange).toHaveBeenLastCalledWith({
      peoplePosition: 'roof',
      vulnerableGroups: ['child'],
    })
  })
})
