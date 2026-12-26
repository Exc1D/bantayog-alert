import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Siren, XCircle } from 'lucide-react'
import { declineRequest } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { useTeamsSentTo } from '../../data/useIncident'
import {
  isWorking,
  requestState,
  teamProblem,
  type HelpRequest,
  type Incident,
  type Team,
} from '../../lib/incidents'
import { townName } from '../../lib/scope'
import { ago, clock, count, countdown, teamStatus } from '../../lib/words'
import { Button, Dialog, DialogButtons, Empty, TextArea } from '../../ui/ui'
import { useAction } from '../../ui/Notices'
import { useWide } from '../../ui/useWide'
import { useOffice } from '../Shell'
import { ChooseTeam, useChoices, usePicked } from './ChooseTeam'
import { DetailHead, DetailPane, InlineMap, RiskBanner } from './Detail'
import { QueueGroup, QueueItem } from './Queue'
import { Teams } from './Teams'
import { useSend } from './useSend'

const IncidentMap = lazy(() => import('./IncidentMap'))

type Seen = Pick<
  Incident,
  'id' | 'type' | 'severity' | 'town' | 'barangay' | 'place' | 'lifeSafety'
>

/** One incident as an agency sees it: a town's request, its own team, or both. */
interface Case extends Seen {
  group: 'answer' | 'moving' | 'past'
  request?: HelpRequest
  teams: Team[]
  at: number
}

const DAY = 24 * 60 * 60_000

function toCase(id: string, request: HelpRequest | undefined, teams: Team[], now: number): Case {
  const known = request?.incident ?? teams.find((team) => team.incident)?.incident
  const lifeSafety = request?.incident?.lifeSafety ?? teams.find((t) => t.lifeSafety)?.lifeSafety
  const place = request?.incident?.place
  const waiting = request !== undefined && requestState(request, now) === 'pending'
  return {
    id,
    type: known?.type ?? 'other',
    severity: known?.severity ?? 'medium',
    town: known?.town ?? (request ? townName(request.townId) : ''),
    barangay: known?.barangay ?? '',
    group: waiting ? 'answer' : teams.some(isWorking) ? 'moving' : 'past',
    teams,
    at: request?.createdAt ?? teams[0]?.sentAt ?? 0,
    ...(place && { place }),
    ...(lifeSafety && { lifeSafety }),
    ...(request && { request }),
  }
}

function useCases(): Case[] {
  const { requests, teams, teamsOn } = useLive()
  const now = useNow()
  return useMemo(() => {
    // Requests arrive newest first; an older one for the same incident is history.
    const latest = new Map<string, HelpRequest>()
    for (const request of requests) {
      if (!latest.has(request.incidentId)) latest.set(request.incidentId, request)
    }
    const ids = [...new Set([...latest.keys(), ...teams.map((team) => team.incidentId)])]
    return ids
      .map((id) => toCase(id, latest.get(id), teamsOn(id), now))
      .filter((found) => found.group !== 'past' || now - found.at < DAY)
      .sort((a, b) => (a.group === 'past' ? b.at - a.at : a.at - b.at))
  }, [requests, teams, teamsOn, now])
}

function pastWord({ request }: Case, now: number): string {
  if (!request) return 'Our team is done'
  const state = requestState(request, now)
  if (state === 'declined') return 'We said no'
  if (state === 'expired') return 'We did not answer in time'
  return 'Our team is done'
}

function NoDialog({ request, onClose }: { request: HelpRequest; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, run] = useAction()
  return (
    <Dialog title="We cannot send anyone" onClose={onClose}>
      <TextArea
        label="Why? The town will read this."
        placeholder="Our only truck is at another fire."
        maxLength={300}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value)
        }}
      />
      <DialogButtons>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="stop"
          busy={busy}
          disabled={reason.trim() === ''}
          onClick={() => {
            void run(
              () => declineRequest(request.id, reason.trim()),
              'The town was told. They will ask someone else.',
            ).then((ok) => {
              if (ok) onClose()
            })
          }}
        >
          Tell the town no
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function Answer({ found, request }: { found: Case; request: HelpRequest }) {
  const now = useNow(1_000)
  const { choices, names } = useChoices(found)
  const [picked, pick] = usePicked(choices)
  const [refusing, setRefusing] = useState(false)
  const [busy, run] = useAction()
  const send = useSend(names)
  return (
    <section aria-label="Next step" className="rounded-2xl border-2 border-info/70 bg-panel p-4">
      <h2 className="text-[19px] font-bold">Can you send a team?</h2>
      <p className="mt-0.5 text-soft">
        {townName(request.townId)} asks for your help. Answer within{' '}
        <strong className="tnum text-ink">{countdown(request.expiresAt, now)}</strong>.
      </p>
      {request.message && <p className="mt-2 text-[17px]">“{request.message}”</p>}
      <div className="mt-3">
        <ChooseTeam choices={choices} picked={picked} onPick={pick} />
      </div>
      <Button
        look="act"
        big
        className="mt-3 w-full"
        busy={busy}
        disabled={picked.length === 0}
        onClick={() => {
          void run(() => send(found.id, picked, request.id))
        }}
      >
        <Siren size={20} aria-hidden="true" />
        {picked.length === 0
          ? 'Choose who goes'
          : `Yes. Send ${picked.length > 2 ? count(picked.length, 'person', 'people') : names(picked)}`}
      </Button>
      <Button
        className="mt-2 w-full"
        onClick={() => {
          setRefusing(true)
        }}
      >
        <XCircle size={18} aria-hidden="true" /> We cannot send anyone
      </Button>
      {refusing && (
        <NoDialog
          request={request}
          onClose={() => {
            setRefusing(false)
          }}
        />
      )}
    </section>
  )
}

function CaseDetail({ found }: { found: Case }) {
  const now = useNow()
  const teams = useTeamsSentTo(found.id)
  const { markSeen } = useOffice()
  const { request, group } = found
  const problem = teamProblem(found.teams, now)
  const requestId = request?.id
  useEffect(() => {
    if (requestId) markSeen(requestId)
    if (problem) markSeen(`${found.id}:${problem}`)
  }, [requestId, problem, found.id, markSeen])
  return (
    <DetailPane>
      <DetailHead
        incident={found}
        back="All incidents"
        when={`${request ? 'Asked' : 'Team sent'} ${ago(found.at, now)}, ${clock(found.at)}`}
      />
      <RiskBanner life={found.lifeSafety} />
      {request?.incident?.description && (
        <p className="whitespace-pre-wrap text-[17px]">“{request.incident.description}”</p>
      )}
      {group === 'answer' && request && <Answer key={request.id} found={found} request={request} />}
      {group === 'past' && (
        <p className="rounded-xl border border-line bg-panel px-4 py-3 font-semibold">
          {pastWord(found, now)}
          {request?.declinedReason && `: “${request.declinedReason}”`}
        </p>
      )}
      <Teams teams={teams} incident={found} />
      <InlineMap incident={found} />
    </DetailPane>
  )
}

const LISTS = [
  { id: 'answer', title: 'Answer now', hint: 'A town asks for your team.' },
  { id: 'moving', title: 'Our teams out', hint: 'Someone of yours is on it.' },
  { id: 'past', title: 'Last 24 hours', hint: 'Finished or refused.' },
] as const

function caseLine(found: Case, now: number): string {
  if (found.group === 'answer' && found.request) {
    return `Answer within ${countdown(found.request.expiresAt, now)}`
  }
  if (found.group === 'past') return pastWord(found, now)
  return found.teams
    .filter(isWorking)
    .map((team) => teamStatus(team.status))
    .join(', ')
}

export function AgencyCases() {
  const { id } = useParams()
  const { scope } = useLive()
  const { isSeen } = useOffice()
  const cases = useCases()
  const now = useNow(5_000)
  const wide = useWide(1280)
  const desktop = useWide(1024)
  const found = cases.find((entry) => entry.id === id)
  const waiting = cases.some((entry) => entry.group !== 'past')
  const homeTown = scope.level === 'agency' ? scope.townId : undefined

  return (
    <div className="flex min-h-0 flex-1">
      {(desktop || !id) && (
        <aside
          aria-label="Incidents"
          className="w-full overflow-y-auto border-r border-line p-4 lg:w-[380px] lg:shrink-0"
        >
          {!waiting && (
            <div className="mb-5">
              <Empty title="No town needs you right now.">
                When a town asks for help, it appears here and this computer rings.
              </Empty>
            </div>
          )}
          {LISTS.map((list) => {
            const rows = cases.filter((entry) => entry.group === list.id)
            return (
              <QueueGroup key={list.id} title={list.title} hint={list.hint} count={rows.length}>
                {rows.map((entry) => (
                  <QueueItem
                    key={entry.id}
                    selected={entry.id === id}
                    row={{
                      ...entry,
                      when: ago(entry.at, now),
                      note: caseLine(entry, now),
                      problem: teamProblem(entry.teams, now),
                      unread: entry.request !== undefined && !isSeen(entry.request.id),
                    }}
                  />
                ))}
              </QueueGroup>
            )
          })}
        </aside>
      )}
      {id && found && <CaseDetail key={id} found={found} />}
      {id && !found && (
        <DetailPane>
          <Empty title="This incident is not with your agency.">
            It may be finished, or another agency has it.
          </Empty>
        </DetailPane>
      )}
      {((desktop && !id) || wide) && (
        <section aria-label="Map" className="min-w-0 flex-1 border-l border-line">
          <Suspense>
            <IncidentMap pins={cases} selectedId={id} townId={homeTown} />
          </Suspense>
        </section>
      )}
    </div>
  )
}
