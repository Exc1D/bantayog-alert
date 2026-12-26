import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockOnSnapshot = vi.hoisted(() => vi.fn())
vi.mock('firebase/firestore', () => ({ onSnapshot: mockOnSnapshot }))

import { onConfirmedSnapshot, UnconfirmedAnswerError } from './confirmed-snapshot.js'

function snap(ids: string[], fromCache: boolean) {
  return { docs: ids.map((id) => ({ id })), empty: ids.length === 0, metadata: { fromCache } }
}

describe('onConfirmedSnapshot', () => {
  let emit: (value: ReturnType<typeof snap>) => void
  const onNext = vi.fn()
  const onError = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    mockOnSnapshot.mockImplementation(
      (_q: unknown, _options: unknown, next: (value: unknown) => void) => {
        emit = next
        return vi.fn()
      },
    )
    onConfirmedSnapshot({} as never, onNext, onError)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('never passes on an empty answer the phone made up while offline', () => {
    emit(snap([], true))

    expect(onNext).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledWith(expect.any(UnconfirmedAnswerError))
  })

  it('passes on an empty answer the server confirmed', () => {
    emit(snap([], false))

    expect(onNext).toHaveBeenCalledOnce()
    expect(onError).not.toHaveBeenCalled()
  })

  it('says so when the connection drops after a confirmed answer, and recovers', () => {
    emit(snap(['flood'], false))
    emit(snap(['flood'], true))

    expect(onNext).toHaveBeenCalledOnce()
    expect(onError).toHaveBeenCalledOnce()

    emit(snap(['flood'], false))
    expect(onNext).toHaveBeenCalledTimes(2)
  })

  it('waits for the server when the phone is online and only has leftovers in memory', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    emit(snap(['my-own-report'], true))

    expect(onNext).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })

  it('does not wait forever for the server when the phone is offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    emit(snap(['my-own-report'], true))

    expect(onNext).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledWith(expect.any(UnconfirmedAnswerError))
  })

  // Without this Firestore stays silent when the server confirms that an
  // empty list really is empty, and the screen would be stuck on the error.
  it('asks Firestore to report when an answer becomes confirmed', () => {
    expect(mockOnSnapshot.mock.calls[0]?.[1]).toEqual({ includeMetadataChanges: true })
  })
})
