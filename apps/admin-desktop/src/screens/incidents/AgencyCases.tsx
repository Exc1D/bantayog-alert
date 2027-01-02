import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { XCircle } from 'lucide-react'
import { declineRequest, markHandled } from '../../data/actions'
import { useClosedRoads } from '../../data/useClosedRoads'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { useTeamsSentTo } from '../../data/useIncident'
import { useNames, useTroubled } from '../../data/useLook'
import { needsSomeone, pastWord, toCases, type Case } from '../../lib/cases'
import { hasCamera, isWorking, requestState, type HelpRequest } from '../../lib/incidents'
import { townName } from '../../lib/scope'
import { needOf, troubleKey } from '../../lib/troubles'
import {
  ago,
  clock,
  count,
  countdown,
  headline,
  helpTitle,
  teamNow,
  type Names,
} from '../../lib/words'
import { MapGuard } from '../../providers/ErrorBoundary'
import { Button, Dialog, DialogButtons, Empty, TextArea } from '../../ui/ui'
import { useAction } from '../../ui/Notices'
import { useWindow } from '../../ui/useWindow'
import { useWide } from '../../ui/useWide'
import { CallTown } from '../CallTown'
import { Nothing } from '../Nothing'
import { useOffice, useSeeSos } from '../office'
import IncidentMap from './IncidentMap'
import { CallSilent } from './CallResponder'
import { ChooseTeam, useChoices } from './ChooseTeam'
import { DetailHead, DetailPane, InlineMap, RiskBanner } from './Detail'
import { History } from './History'
import { PlaceDoubt } from './PlaceDoubt'
import { QueueGroup, QueueItem } from './Queue'
import { LeaveNote, NotesForMe } from './ShiftNotes'
import { Teams } from './Teams'
import { HearTeam, TellTeam } from './TellTeam'
import { SendButton } from './SendButton'
import { SentUnsure, type Going } from './SentUnsure'
import { usePicked } from './usePicked'
import { useSend } from './useSend'
import { ListLayout } from './ListLayout'

function useCases(): Case[] {
  const { requests, teams, sos, around } = useLive()
  const now = useNow()
  return useMemo(
    () =>
      toCases(
        [...requests, ...teams, ...sos].map((one) => one.incidentId),
        around,
        now,
      ),
    [requests, teams, sos, around, now],
  )
}

const SAID_NO = 'Your agency already said no.'

/** Why nobody has to say no any more. */
function alreadyAnswered({ request, teams }: Case, now: number): string | null {
  const state = request && requestState(request, now)
  if (state === 'pending') return null
  if (state === 'accepted')
    return teams.some(isWorking) ? 'Your agency already sent someone.' : null
  return (
    {
      declined: SAID_NO,
      withdrawn: 'The town took this request back.',
      fulfilled: 'The town closed this incident.',
    }[state ?? ''] ?? 'The time to answer is over.'
  )
}

function NoDialog({
  found,
  request,
  onClose,
}: {
  found: Case
  request: HelpRequest
  onClose: () => void
}) {
  const [reason, setReason] = useState('')
  const { act, busy, isOver } = useWindow(onClose, alreadyAnswered(found, useNow()))
  if (isOver) return null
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
      <DialogButtons missing={reason.trim() === '' && 'Write why first.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="stop"
          busy={busy}
          disabled={reason.trim() === ''}
          onClick={() => {
            void act(
              () => declineRequest(request.id, reason.trim()),
              'The town was told. They will ask someone else.',
              SAID_NO,
            )
          }}
        >
          Tell the town no
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function AnswerHead({ found }: { found: Case }) {
  const now = useNow(1_000)
  const names = useNames()
  const { request } = found
  const troubles = needsSomeone(found)
  const town = townName(found.townId)
  const asked = request && requestState(request, now) === 'pending'
  return (
    <>
      <h2 className="text-[19px] font-bold">
        {troubles.length > 0 ? helpTitle(troubles, names) : 'Can you send a team?'}
      </h2>
      <p className="mt-0.5 text-soft">
        {asked ? (
          <>
            {town} asks for your help. Answer within{' '}
            <strong className="tnum text-ink">{countdown(request.expiresAt, now)}</strong>.
          </>
        ) : troubles[0]?.kind === 'sos' ? (
          `Send someone who is near, and call ${town}.`
        ) : (
          `${town} counts on your agency for this.`
        )}
      </p>
      {asked && request.message && <p className="mt-2 text-[17px]">“{request.message}”</p>}
    </>
  )
}

/** "We have nobody": a request is refused in words, a team of our own is let go. */
function CannotSend({
  found,
  open,
  onRefuse,
}: {
  found: Case
  open: HelpRequest | undefined
  onRefuse: () => void
}) {
  const [busy, run] = useAction()
  const lost = needsSomeone(found).flatMap(({ kind, team }) =>
    team && kind !== 'sos' ? [{ kind: 'team' as const, id: team.dispatchId }] : [],
  )
  // Nobody can be excused from an SOS. It ends when someone answers it.
  if (!open && lost.length === 0) return null
  return (
    <Button
      className="w-full"
      busy={busy}
      onClick={() => {
        if (open) onRefuse()
        else void run(() => markHandled(lost), 'Noted. The town still has to send someone else.')
      }}
    >
      <XCircle size={18} aria-hidden="true" /> We cannot send anyone
    </Button>
  )
}

/** The request that sending someone answers, while the server still takes it. */
function openRequest({ request }: Case, now: number): HelpRequest | undefined {
  const state = request && requestState(request, now)
  return state === 'pending' || state === 'accepted' ? request : undefined
}

const STEP = 'rounded-2xl border-2 border-info/70 bg-panel p-4'

interface StepProps {
  found: Case
  onRefuse: () => void
}

const sendLabel = (who: string, open: HelpRequest | undefined) =>
  who && `${open?.status === 'pending' ? 'Yes. ' : ''}Send ${who}`

function Answer({ found, onRefuse }: StepProps) {
  const now = useNow()
  const { choices, located, names } = useChoices(found, needOf(needsSomeone(found)))
  const { picked, pick, paused } = usePicked(choices, located)
  const [busy, run] = useAction()
  const [going, setGoing] = useState<Going | null>(null)
  const { stale } = useLive()
  const { send, unsure } = useSend(names)
  const who = picked.length > 2 ? count(picked.length, 'person', 'people') : names(picked)
  const open = openRequest(found, now)
  const isTheirsAlready = open?.status === 'accepted' && found.teams.some(isWorking)
  const lost = unsure ?? (busy && stale ? going : null)
  if (lost) {
    return (
      <section aria-label="Next step" className={STEP}>
        <h2 className="mb-1 text-[19px] font-bold">The connection was lost</h2>
        <SentUnsure {...lost} />
      </section>
    )
  }
  return (
    <>
      <section aria-label="Next step" className={STEP}>
        <AnswerHead found={found} />
        <div className="mt-3">
          <CallSilent troubles={needsSomeone(found)} />
          <ChooseTeam choices={choices} located={located} picked={picked} onPick={pick} />
        </div>
      </section>
      <SendButton
        label={sendLabel(who, open)}
        busy={busy}
        paused={paused}
        onSend={() => {
          setGoing({ uids: picked, who })
          void run(() => send(found.id, picked, open?.id))
        }}
      />
      <CannotSend found={found} onRefuse={onRefuse} open={isTheirsAlready ? undefined : open} />
    </>
  )
}

/** Opening a case answers its alarm. The next thing that goes wrong rings again. */
function useHeard({ id, request }: Case) {
  const { markSeen } = useOffice()
  const troubled = useTroubled(useNow()).find((one) => one.id === id)
  const keys = [
    request?.id ?? id,
    ...(troubled?.troubles ?? []).map((trouble) => troubleKey(id, trouble)),
  ].join(' ')
  useEffect(() => {
    keys.split(' ').forEach(markSeen)
  }, [keys, markSeen])
}

function Said({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-line bg-panel px-4 py-3 font-semibold">{children}</p>
  )
}

const refusal = (request: HelpRequest | undefined) =>
  request?.declinedReason && `“${request.declinedReason}”`

function CaseStep({ found, onRefuse }: StepProps) {
  const now = useNow()
  const { request, group } = found
  if (group === 'moving') return null
  if (group === 'past') {
    return <Said>{[pastWord(found, now), refusal(request)].filter(Boolean).join(': ')}</Said>
  }
  if (isOnlySos(found, now)) {
    return (
      <Said>
        Your team’s work here has ended, but their SOS has no answer yet. Use the red bar.
      </Said>
    )
  }
  // Our team is going, and only has to be told something. That has its own box.
  const asked = request && requestState(request, now) === 'pending'
  if (!asked && needsSomeone(found).length === 0) return null
  return <Answer key={request?.id ?? found.id} found={found} onRefuse={onRefuse} />
}

/** Nobody is asked for and nobody is going, but someone still waits for an answer to an SOS. */
const isOnlySos = (found: Case, now: number) =>
  !openRequest(found, now) &&
  needsSomeone(found).every(({ kind }) => kind === 'sos') &&
  !found.teams.some(isWorking)

function CaseDetail({ found }: { found: Case }) {
  useHeard(found)
  const seeSos = useSeeSos(found.id)
  useEffect(seeSos, [seeSos])
  const now = useNow()
  const teams = useTeamsSentTo(found.id)
  const { request } = found
  // Kept here, because the button leaves the page as soon as the request is over.
  const [refusing, setRefusing] = useState(false)
  const close = useCallback(() => {
    setRefusing(false)
  }, [])
  const words = request?.incident?.description
  return (
    <DetailPane onPointerDown={seeSos} onKeyDown={seeSos}>
      <DetailHead
        incident={found}
        back="All incidents"
        when={`${request ? 'Asked' : 'Team sent'} ${ago(found.at, now)}, ${clock(found.at)}`}
      />
      <RiskBanner life={found.lifeSafety} />
      <CallTown townId={found.townId} label={`${townName(found.townId)} MDRRMO`} />
      <PlaceDoubt incident={found} askTown={`${townName(found.townId)} MDRRMO`} />
      <HearTeam teams={teams} />
      <TellTeam teams={teams} />
      {words && <p className="whitespace-pre-wrap text-[17px]">“{words}”</p>}
      <CaseStep
        found={found}
        onRefuse={() => {
          setRefusing(true)
        }}
      />
      {refusing && request && <NoDialog found={found} request={request} onClose={close} />}
      <Teams teams={teams} incident={found} />
      <InlineMap incident={found} />
      <History incidentId={found.id} />
    </DetailPane>
  )
}

const LISTS = [
  { id: 'answer', title: 'Answer now', hint: 'A town or a team waits for you.' },
  { id: 'moving', title: 'Our teams out', hint: 'Your people were sent.' },
  { id: 'past', title: 'Last 24 hours', hint: 'Finished or refused.' },
] as const

function caseLine(found: Case, names: Names, now: number): string {
  if (needsSomeone(found).length > 0) return 'Send someone else'
  if (found.request && requestState(found.request, now) === 'pending') {
    return `Answer within ${countdown(found.request.expiresAt, now)}`
  }
  if (found.group === 'past') return pastWord(found, now)
  return found.teams
    .filter(isWorking)
    .map((team) => `${names.team(team)}: ${teamNow(team, now).toLowerCase()}`)
    .join(', ')
}

function CaseList({ cases, selectedId }: { cases: Case[]; selectedId: string | undefined }) {
  const { isSeen } = useOffice()
  const names = useNames()
  const now = useNow(5_000)
  return (
    <>
      {cases.every((entry) => entry.group === 'past') && (
        <div className="mb-5">
          <Nothing title="No town needs you right now.">
            When a town asks for help, it appears here and this computer rings.
          </Nothing>
        </div>
      )}
      {LISTS.map((list) => {
        const rows = cases.filter((entry) => entry.group === list.id)
        return (
          <QueueGroup key={list.id} title={list.title} hint={list.hint} count={rows.length}>
            {rows.map((entry) => (
              <QueueItem
                key={entry.id}
                selected={entry.id === selectedId}
                row={{
                  ...entry,
                  when: ago(entry.at, now),
                  note: caseLine(entry, names, now),
                  problem: headline(entry.troubles, names),
                  hasCamera: entry.teams.some(hasCamera),
                  unread: entry.request !== undefined && !isSeen(entry.request.id),
                }}
              />
            ))}
          </QueueGroup>
        )
      })}
    </>
  )
}

export function AgencyCases() {
  const { id } = useParams()
  const { scope } = useLive()
  const cases = useCases()
  const wide = useWide(1280)
  const desktop = useWide(1024)
  const found = cases.find((entry) => entry.id === id)
  const homeTown = scope.level === 'agency' ? scope.townId : undefined
  const roads = useClosedRoads([
    ...cases.map(({ townId }) => townId),
    ...(homeTown ? [homeTown] : []),
  ])

  return (
    <ListLayout
      list={
        (desktop || !id) && (
          <>
            <NotesForMe />
            <CaseList cases={cases} selectedId={id} />
            <LeaveNote />
          </>
        )
      }
      map={
        ((desktop && !id) || wide) && (
          <MapGuard>
            <IncidentMap pins={cases} roads={roads} selectedId={id} townId={homeTown} />
          </MapGuard>
        )
      }
      detail={
        id &&
        (found ? (
          <CaseDetail key={id} found={found} />
        ) : (
          <DetailPane>
            <Empty title="This incident is not with your agency.">
              It may be finished, or another agency has it.
            </Empty>
          </DetailPane>
        ))
      }
    />
  )
}
