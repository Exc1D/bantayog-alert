import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { RescueDetailsFields } from './RescueDetailsFields'

describe('RescueDetailsFields', () => {
  it('lets the reporter take back "Are you with them?" by tapping the answer again', () => {
    const onChange = vi.fn()
    render(<RescueDetailsFields value={{ reporterOnScene: false }} onChange={onChange} />)

    fireEvent.click(screen.getByRole('button', { name: /no, reporting for someone else/i }))

    expect(onChange).toHaveBeenCalledWith({})
  })

  it('records the answer the reporter taps', () => {
    const onChange = vi.fn()
    render(<RescueDetailsFields value={{}} onChange={onChange} />)

    fireEvent.click(screen.getByRole('button', { name: /yes, i am with them/i }))

    expect(onChange).toHaveBeenCalledWith({ reporterOnScene: true })
  })
})
