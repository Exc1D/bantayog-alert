import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { NoticeBar, NoticesProvider } from './Notices'
import { useWindow } from './useWindow'

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <NoticesProvider>
      {children}
      <NoticeBar />
    </NoticesProvider>
  </MemoryRouter>
)
const onClose = vi.fn()
const start = () =>
  renderHook<ReturnType<typeof useWindow>, { over: string | null }>(
    ({ over }) => useWindow(onClose, over),
    { wrapper, initialProps: { over: null } },
  )
beforeEach(() => {
  onClose.mockClear()
})

it('closes and says why when someone else settled it first', () => {
  const { result, rerender } = start()
  expect(result.current.isOver).toBe(false)
  rerender({ over: 'It was already closed.' })
  expect(onClose).toHaveBeenCalled()
  expect(document.body).toHaveTextContent('It was already closed.')
})

it('never says that someone else did what was done here', async () => {
  const { result, rerender } = start()
  let finish: (value: null) => void = vi.fn()
  const action = () =>
    new Promise<null>((resolve) => {
      finish = resolve
    })
  act(() => {
    void result.current.act(action, 'Closed.')
  })
  // The page hears of it before the answer comes back.
  rerender({ over: 'It was already closed.' })
  expect(onClose).not.toHaveBeenCalled()
  await act(async () => {
    finish(null)
    await Promise.resolve()
  })
  expect(onClose).toHaveBeenCalledOnce()
  expect(document.body).toHaveTextContent('Closed.')
  expect(document.body).not.toHaveTextContent('already')
})

it('stays when it did not work', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const { result } = start()
  await act(async () => {
    await result.current.act(() => Promise.reject(new Error('no')), 'Closed.')
  })
  expect(onClose).not.toHaveBeenCalled()
  expect(result.current.busy).toBe(false)
})

it('does not call it someone else’s when our own late try went through', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const { result, rerender } = start()
  const lost = Object.assign(new Error('internal'), { code: 'functions/internal' })
  await act(async () => {
    await result.current.act(() => Promise.reject(lost), 'Closed.', 'It was already closed.')
  })
  rerender({ over: 'It was already closed.' })
  expect(onClose).toHaveBeenCalledOnce()
  expect(document.body).toHaveTextContent('Closed.')
  expect(document.body).not.toHaveTextContent('already')
})
