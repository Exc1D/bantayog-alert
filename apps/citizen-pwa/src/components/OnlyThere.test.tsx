import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { beforeEach, expect, it } from 'vitest'
import type { AlertDoc } from '@bantayog/shared-types'
import { setHomeBarangay } from '../hooks/useHomeBarangay.js'
import { setHomeTown } from '../hooks/useHomeTown.js'
import { IfYouAreNot, IfYouAreThere } from './OnlyThere.js'

const order: AlertDoc = {
  ...{ id: 'a', title: 'Evacuation order', body: '', severity: 'critical', publishedBy: '' },
  publishedAt: 0,
}
const show = (barangays?: string[]) => {
  const alert = barangays ? { ...order, barangays } : order
  return render(
    <>
      <p>
        <IfYouAreThere alert={alert} />
      </p>
      <IfYouAreNot alert={alert} />
    </>,
  )
}

beforeEach(() => {
  setHomeTown(undefined)
})

it('tells the people of one barangay to go, and the others to get ready', () => {
  const { container } = show(['Gaboc'])
  expect(container).toHaveTextContent(/^If you are in Gaboc/)
  expect(screen.getByText(/^Not in Gaboc\? Get ready/)).toBeInTheDocument()
  expect(container).not.toHaveTextContent(/safe/i)
  // Without a town there is nothing to choose from.
  expect(screen.queryByRole('combobox')).toBeNull()
})

it('reads two barangays as either one, not as an address', () => {
  expect(show(['Gaboc', 'Colasi']).container).toHaveTextContent(/^If you are in Gaboc or Colasi/)
})

it('does not write out a long list again', () => {
  expect(show(['A', 'B', 'C', 'D']).container).toHaveTextContent(/one of these barangays/)
})

it('says nothing when it is for the whole town', () => {
  expect(show().container).toHaveTextContent(/^$/)
})

it('asks which barangay, and then speaks to them', async () => {
  const user = userEvent.setup()
  setHomeTown('mercedes')
  const { container } = show(['Gaboc'])
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Which barangay are you in?' }),
    'Gaboc',
  )
  // The title says it is for them. What is left is the way out of a wrong answer.
  expect(container).not.toHaveTextContent(/If you are in|Not in Gaboc/)
  // The title can be far above, so the answer also stands under what was pressed.
  expect(screen.getByRole('status')).toHaveTextContent('Gaboc, this is for you. Follow it now.')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Your barangay' }), 'San Roque')
  expect(container).toHaveTextContent(
    /^You are in San Roque: get ready, and listen to your barangay\. If you are in Gaboc:/,
  )
  expect(screen.getByRole('status')).toHaveTextContent(/^You are in San Roque: get ready/)
  expect(container).not.toHaveTextContent(/safe|not for you/i)
})

it('never takes the barangay of another town with the same name', () => {
  setHomeTown('daet')
  setHomeBarangay('Barangay I')
  setHomeTown('mercedes')
  expect(show(['Barangay I']).container).toHaveTextContent(/^If you are in Barangay I/)
})
