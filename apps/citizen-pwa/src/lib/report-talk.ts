import { openQuestion, type TalkMessage } from '@bantayog/shared-validators'
import type { MyReport } from '../components/MapTab/types.js'
import { savedStory } from './story-store.js'

const OVER: readonly string[] = ['resolved', 'closed']
export const isFinished = ({ status }: MyReport) => OVER.includes(status)

/** The office has it, and the person did not take it back. */
export const canTalk = ({ lastStatusAt, status }: MyReport) =>
  lastStatusAt !== undefined && status !== 'cancelled'

/** They say how it ended. Only the newest answer counts, and a new ending asks again. */
export function solvedAnswer(talk: TalkMessage[], report: MyReport): TalkMessage | undefined {
  if (!isFinished(report)) return undefined
  const since = report.lastStatusAt ?? 0
  return talk.filter(({ at, isSolved }) => isSolved !== undefined && at >= since).pop()
}

export const lastOfOffice = (talk: TalkMessage[]) =>
  talk.filter(({ from }) => from === 'office').pop()

/** The phone knows that the office wrote, but does not have the words. */
export const isWordMissing = ({ officeWroteAt = 0 }: MyReport, talk: TalkMessage[]) =>
  officeWroteAt > (lastOfOffice(talk)?.at ?? 0)

/** After this it is no longer worth asking in the list of reports. */
const ASK_SOLVED_MS = 7 * 86_400_000

/** What the person still has to do about a report: read, answer, or say how it ended. */
export function waitingFor(report: MyReport): 'wrote' | 'asks' | 'solved' | null {
  if (!canTalk(report)) return null
  const { talk } = savedStory(report.publicRef)
  if (isWordMissing(report, talk)) return 'wrote'
  if (openQuestion(talk)) return 'asks'
  const isFresh = Date.now() - (report.lastStatusAt ?? 0) < ASK_SOLVED_MS
  return isFinished(report) && isFresh && !solvedAnswer(talk, report) ? 'solved' : null
}
