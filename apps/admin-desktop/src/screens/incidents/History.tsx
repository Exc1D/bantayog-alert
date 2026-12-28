import { useEffect, useState } from 'react'
import { loadHistory, putPlaceBack } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNames } from '../../data/useLook'
import { useNow } from '../../data/useNow'
import { historyWords, type HistoryLine } from '../../lib/history'
import { requestState } from '../../lib/incidents'
import { clock, teamNow } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import { Button } from '../../ui/ui'

// The server writes some lines just after the change itself.
const SETTLE_MS = 1_000

/** Changes whenever something happened to this incident. */
function useLastChange(incidentId: string): string {
  const { incidents, around } = useLive()
  const now = useNow()
  const { teams, requests, sos } = around(incidentId)
  const incident = incidents.find(({ id }) => id === incidentId)
  return JSON.stringify([
    [incident?.status, incident?.changedAt, incident?.isPublic],
    [incident?.place, incident?.landmark, incident?.doubt, incident?.lifeSafety],
    teams.map((team) => [team.dispatchId, team.sentAt, teamNow(team, now)]),
    teams.map((team) => [
      team.backupAt,
      team.handledAt,
      team.movedOnAt,
      team.tell?.at,
      team.says?.at,
    ]),
    requests.map((request) => [request.id, requestState(request, now), request.handledAt]),
    sos.map((team) => [team.dispatchId, team.sosAt]),
  ])
}

function PutBack({
  incidentId,
  way: { change, seen, undo },
}: {
  incidentId: string
  way: NonNullable<HistoryLine['putBack']>
}) {
  const [busy, run] = useAction()
  return (
    <Button
      busy={busy}
      onClick={() => {
        void run(() => putPlaceBack(incidentId, change, seen), 'The old place is back.')
      }}
    >
      {undo ? 'Put the old place back' : 'Put this place back'}
    </Button>
  )
}

/** Who did what and when, read only while someone has it open. */
export function History({
  incidentId,
  canChange = false,
}: {
  incidentId: string
  /** Whether a wrong place can still be put back from here. */
  canChange?: boolean
}) {
  const names = useNames()
  const [open, setOpen] = useState(false)
  const [lines, setLines] = useState<HistoryLine[] | 'failed'>()
  const lastChange = useLastChange(incidentId)
  const isRead = lines !== undefined
  useEffect(() => {
    if (!open) return
    let current = true
    const timer = setTimeout(
      () => {
        loadHistory(incidentId).then(
          (read) => {
            if (current) setLines(read)
          },
          () => {
            if (current) setLines('failed')
          },
        )
      },
      isRead ? SETTLE_MS : 0,
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
    // Having read it is no reason to read it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, incidentId, lastChange])
  return (
    <details
      className="rounded-xl border border-line bg-panel"
      onToggle={(e) => {
        setOpen(e.currentTarget.open)
      }}
    >
      <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold">
        Everything that happened, and who did it
      </summary>
      <div className="border-t border-line px-4 py-3 text-[14px]">
        {lines === undefined && <p className="text-soft">Loading…</p>}
        {lines === 'failed' && (
          <p className="text-warn">It could not be loaded. Close this and open it again.</p>
        )}
        {Array.isArray(lines) && (
          <ol className="space-y-2">
            {lines.map((line, i) => {
              const words = historyWords(line, names.agency)
              return (
                words && (
                  <li key={`${String(line.at)}-${String(i)}`} className="flex gap-3">
                    <time className="tnum w-32 shrink-0 text-quiet">{clock(line.at)}</time>
                    <span className="min-w-0">
                      {words}
                      {line.putBack && canChange && (
                        <span className="mt-1 block">
                          <PutBack incidentId={incidentId} way={line.putBack} />
                        </span>
                      )}
                    </span>
                  </li>
                )
              )
            })}
          </ol>
        )}
      </div>
    </details>
  )
}
