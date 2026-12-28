import { useEffect, useMemo, useRef } from 'react'
import { heardFrom } from '../lib/asks'
import { useNotices } from '../ui/Notices'
import { useLive } from './LiveData'
import { useNames } from './useLook'

/** Whoever asked is often on another page by the time the answer comes. */
export function useHeard(): void {
  const { teams, responders, ready } = useLive()
  const names = useNames()
  const notices = useNotices()
  const heard = useMemo(
    () => [
      ...teams.flatMap((team) => heardFrom({ ...team, name: names.team(team) })),
      ...responders.flatMap(heardFrom),
    ],
    [teams, responders, names],
  )
  const known = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!ready) return
    const before = known.current
    known.current = new Set([...(before ?? []), ...heard.map(({ key }) => key)])
    // What was there when the page opened is no news.
    const news = before ? heard.filter(({ key }) => !before.has(key)).at(-1) : undefined
    if (!news) return
    const { words, incidentId, spot } = news
    notices.heard(words, incidentId && `/incidents/${incidentId}#${spot}`)
  }, [ready, heard, notices])
}
