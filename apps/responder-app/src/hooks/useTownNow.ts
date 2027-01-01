import { useJobs } from '../data/Jobs'
import { isWorking } from '../data/job'
import { useMe } from '../data/useMe'

/** The town of the job in hand: an office can send them outside their own. Otherwise their own. */
export function useTownNow(): string | undefined {
  const { open, uid } = useJobs()
  const { me } = useMe(uid)
  const job = open.find(({ now, townId }) => isWorking(now) && townId !== '')
  return job?.townId ?? me?.townId
}
