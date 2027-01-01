const TIME = { hour: 'numeric', minute: '2-digit' } as const

/** "2:07 PM", with the day when it was not today. */
export function whenSaid(at: number): string {
  const isToday = new Date(at).toDateString() === new Date().toDateString()
  return new Intl.DateTimeFormat('en-PH', {
    ...TIME,
    ...(!isToday && { month: 'short', day: 'numeric' }),
  }).format(at)
}
