import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { useSendAndRing } from '../screens/public/useSendAndRing'
import { NoticeBar, NoticesProvider, useAction } from '../ui/Notices'

interface Answer {
  rang: boolean
  phones?: number
}

function Sender({ answer }: { answer: Answer }) {
  const [, run] = useAction()
  const sendAndRing = useSendAndRing()
  const send = () =>
    sendAndRing(
      'Warning sent.',
      (action) => run(action, 'Warning sent.'),
      () => Promise.resolve(answer),
    )
  return <button onClick={() => void send()}>Send</button>
}

it.each<[Answer, string | RegExp]>([
  [{ rang: true }, 'Warning sent.'],
  [{ rang: true, phones: 312 }, 'Warning sent. 312 phones ring for it.'],
  [{ rang: true, phones: 0 }, /nobody there lets their phone ring yet. Call the barangays/],
  [{ rang: false, phones: 312 }, /^It is in the app, but the phones did not ring/],
])('says whether the phones rang: %j', async (answer, words) => {
  render(
    <MemoryRouter>
      <NoticesProvider>
        <Sender answer={answer} />
        <NoticeBar />
      </NoticesProvider>
    </MemoryRouter>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText(words)).toBeVisible()
})
