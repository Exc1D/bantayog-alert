import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { expect, it } from 'vitest'
import type { AlertDoc } from '@bantayog/shared-types'
import { IfYouAreNot, IfYouAreThere } from './OnlyThere.js'

const order: AlertDoc = {
  ...{ id: 'a', title: 'Evacuation order', body: '', severity: 'critical', publishedBy: '' },
  publishedAt: 0,
}
const show = (barangays?: string[]) => {
  const alert = barangays ? { ...order, barangays } : order
  return render(
    <>
      <IfYouAreThere alert={alert} />
      <IfYouAreNot alert={alert} />
    </>,
  )
}

it('tells the people of one barangay to go, and the others to get ready', () => {
  const { container } = show(['Gaboc'])
  expect(container).toHaveTextContent(/^If you are in Gaboc/)
  expect(screen.getByText(/^Not in Gaboc\? Get ready/)).toBeInTheDocument()
  expect(container).not.toHaveTextContent(/safe/i)
})

it('does not write out a long list again', () => {
  expect(show(['A', 'B', 'C', 'D']).container).toHaveTextContent(/one of these barangays/)
})

it('says nothing when it is for the whole town', () => {
  expect(show().container).toBeEmptyDOMElement()
})
