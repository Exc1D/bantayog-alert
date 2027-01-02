const TIME = { hour: 'numeric', minute: '2-digit' } as const

/** "2:07 PM", with the day when it was not today. */
export function whenSaid(at: number): string {
  const isToday = new Date(at).toDateString() === new Date().toDateString()
  return new Intl.DateTimeFormat('en-PH', {
    ...TIME,
    ...(!isToday && { month: 'short', day: 'numeric' }),
  }).format(at)
}

const DAY_AND_TIME = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', ...TIME })

/** "Jan 2, 8:05 AM", for words that are passed on or read on another day. */
export const dayAndTime = (at: number): string => DAY_AND_TIME.format(at)
