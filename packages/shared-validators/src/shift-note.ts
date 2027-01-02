export const MAX_SHIFT_NOTE = 500

/** What the person who leaves tells whoever sits down at this desk next. */
export interface ShiftNote {
  id: string
  at: number
  byUid: string
  by: string
  words: string
  /** Everybody who pressed "Got it", the writer too. */
  readBy: { uid: string; name: string; at: number }[]
}
