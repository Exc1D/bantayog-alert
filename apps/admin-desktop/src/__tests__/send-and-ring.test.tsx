import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { useSendAndRing } from '../screens/public/useSendAndRing'
import { NoticeBar, NoticesProvider, useAction } from '../ui/Notices'

function Sender({ rang }: { rang: boolean }) {
  const [, run] = useAction()
  const sendAndRing = useSendAndRing()
  const send = () =>
    sendAndRing(
      (action) => run(action, 'Warning sent.'),
      () => Promise.resolve({ rang }),
    )
  return <button onClick={() => void send()}>Send</button>
}

it.each([
  [true, 'Warning sent.'],
  [false, /^It is in the app, but the phones did not ring/],
])('says whether the phones rang: %s', async (rang, words) => {
  render(
    <MemoryRouter>
      <NoticesProvider>
        <Sender {...{ rang }} />
        <NoticeBar />
      </NoticesProvider>
    </MemoryRouter>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText(words)).toBeVisible()
})
