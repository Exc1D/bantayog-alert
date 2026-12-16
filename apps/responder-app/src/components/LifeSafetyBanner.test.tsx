import { describe, it, expect } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { LifeSafetyBanner } from './LifeSafetyBanner'

describe('LifeSafetyBanner', () => {
  it('tells the team how many people, who is vulnerable and where they are', () => {
    render(
      <LifeSafetyBanner
        lifeSafety={{
          trapped: true,
          injured: false,
          peopleNeedingHelp: 4,
          vulnerableGroups: ['older_adult', 'child'],
          peoplePosition: 'roof',
        }}
      />,
    )
    const banner = screen.getByRole('alert', { name: /life safety/i })
    expect(banner).toHaveTextContent('People trapped')
    expect(banner).toHaveTextContent('4 people need help')
    expect(banner).toHaveTextContent('Older adult')
    expect(banner).toHaveTextContent('Child or infant')
    expect(banner).toHaveTextContent('On the roof')
  })

  it('warns that the reporter is not with the people, so the pin and callback are theirs', () => {
    render(
      <LifeSafetyBanner lifeSafety={{ trapped: true, injured: false, reporterOnScene: false }} />,
    )
    const banner = screen.getByRole('alert', { name: /life safety/i })
    expect(banner).toHaveTextContent(/reporter is not with them/i)
    expect(banner).toHaveTextContent(/map pin and the callback number are the reporter/i)
  })

  it('says "1 person" for a single person', () => {
    render(
      <LifeSafetyBanner lifeSafety={{ trapped: false, injured: true, peopleNeedingHelp: 1 }} />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('1 person needs help')
  })

  it('renders nothing without a brief', () => {
    const { container } = render(<LifeSafetyBanner lifeSafety={undefined} />)
    expect(container).toBeEmptyDOMElement()
  })
})
