import { onSnapshot, type Query, type QuerySnapshot, type Unsubscribe } from 'firebase/firestore'

/** The server has not answered, so nobody knows whether there is danger. */
export class UnconfirmedAnswerError extends Error {
  constructor() {
    super('The server has not confirmed this list: the phone may be offline')
    this.name = 'UnconfirmedAnswerError'
  }
}

/**
 * onSnapshot for lists people rely on for safety.
 *
 * With no connection, Firestore answers from the phone's memory, which is
 * usually an empty list. Shown as it is, that reads "no alerts, all calm" in
 * the middle of a flood. This passes on only what the server confirmed; when
 * it can't, it reports an error, and callers keep the last confirmed list.
 */
export function onConfirmedSnapshot(
  query: Query,
  onNext: (snapshot: QuerySnapshot) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  let wasConfirmed = false
  return onSnapshot(
    query,
    // Otherwise Firestore says nothing when the server confirms that an empty
    // list really is empty, or when the connection drops.
    { includeMetadataChanges: true },
    (snapshot) => {
      if (!snapshot.metadata.fromCache) {
        wasConfirmed = true
        onNext(snapshot)
        return
      }
      // Online with a few documents left over from another screen: the server's
      // answer is on its way, so stay in the loading state.
      const answerIsComing = !wasConfirmed && !snapshot.empty && navigator.onLine
      if (!answerIsComing) onError(new UnconfirmedAnswerError())
    },
    onError,
  )
}
