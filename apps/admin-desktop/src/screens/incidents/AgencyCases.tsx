import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { XCircle } from 'lucide-react'
import { declineRequest } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { useTeamsSentTo } from '../../data/useIncident'
import { useNames, useTroubled } from '../../data/useLook'
import { ownTroubles, pastWord, toCases, type Case } from '../../lib/cases'
import { isWorking, type HelpRequest } from '../../lib/incidents'
import { townName } from '../../lib/scope'
import { troubleKey } from '../../lib/troubles'
import { ago, clock, count, countdown, headline, teamNow, type Names } from '../../lib/words'
import { Button, Dialog, DialogButtons, Empty, TextArea } from '../../ui/ui'
import { useAction } from '../../ui/Notices'
import { useWide } from '../../ui/useWide'
import { useOffice } from '../office'
import { ChooseTeam, useChoices, usePicked } from './ChooseTeam'
import { DetailHead, DetailPane, InlineMap, RiskBanner } from './Detail'
import { History } from './History'
import { QueueGroup, QueueItem } from './Queue'
import { Teams } from './Teams'
import { SendButton } from './SendButton'
import { useSend } from './useSend'
import { ListLayout } from './ListLayout'

const IncidentMap = lazy(() => import('./IncidentMap'))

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
      <DialogButtons missing={reason.trim() === '' && 'Write why first.'}>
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

function AnswerHead({ found, request }: { found: Case; request: HelpRequest }) {
  const now = useNow(1_000)
  const names = useNames()
  const town = townName(request.townId)
  const lost = headline(
    ownTroubles({ ...found, requests: [request], sos: [] }, now),
    found.teams,
    names,
  )
  return (
    <>
      <h2 className="text-[19px] font-bold">
        {lost ? `${lost}. Send someone else` : 'Can you send a team?'}
      </h2>
      <p className="mt-0.5 text-soft">
        {found.lost ? (
          `${town} is still waiting for your agency.`
        ) : (
          <>
            {town} asks for your help. Answer within{' '}
            <strong className="tnum text-ink">{countdown(request.expiresAt, now)}</strong>.
          </>
        )}
      </p>
    </>
  )
}

function Answer({ found, request }: { found: Case; request: HelpRequest }) {
  const { choices, names } = useChoices(found)
  const [picked, pick] = usePicked(choices)
  const [refusing, setRefusing] = useState(false)
  const [busy, run] = useAction()
  const send = useSend(names)
  const who = picked.length > 2 ? count(picked.length, 'person', 'people') : names(picked)
  return (
    <>
      <section aria-label="Next step" className="rounded-2xl border-2 border-info/70 bg-panel p-4">
        <AnswerHead found={found} request={request} />
        {request.message && <p className="mt-2 text-[17px]">“{request.message}”</p>}
        <div className="mt-3">
          <ChooseTeam choices={choices} picked={picked} onPick={pick} />
        </div>
      </section>
      <SendButton
        label={who && `${found.lost ? '' : 'Yes. '}Send ${who}`}
        busy={busy}
        onSend={() => {
          void run(() => send(found.id, picked, request.id))
        }}
      />
      <Button
        className="w-full"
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

function CaseStep({ found }: { found: Case }) {
  const now = useNow()
  const { request, group } = found
  if (group === 'answer' && request) {
    return <Answer key={request.id} found={found} request={request} />
  }
  if (group !== 'past') return null
  return (
    <p className="rounded-xl border border-line bg-panel px-4 py-3 font-semibold">
      {pastWord(found, now)}
      {request?.declinedReason && `: “${request.declinedReason}”`}
    </p>
  )
}

function CaseDetail({ found }: { found: Case }) {
  useHeard(found)
  const now = useNow()
  const teams = useTeamsSentTo(found.id)
  const { request } = found
  const words = request?.incident?.description
  return (
    <DetailPane>
      <DetailHead
        incident={found}
        back="All incidents"
        when={`${request ? 'Asked' : 'Team sent'} ${ago(found.at, now)}, ${clock(found.at)}`}
      />
      <RiskBanner life={found.lifeSafety} />
      {words && <p className="whitespace-pre-wrap text-[17px]">“{words}”</p>}
      <CaseStep found={found} />
      <Teams teams={teams} incident={found} />
      <InlineMap incident={found} />
      <History incidentId={found.id} />
    </DetailPane>
  )
}

const LISTS = [
  { id: 'answer', title: 'Answer now', hint: 'A town is waiting for your team.' },
  { id: 'moving', title: 'Our teams out', hint: 'Someone of yours is on it.' },
  { id: 'past', title: 'Last 24 hours', hint: 'Finished or refused.' },
] as const

function caseLine(found: Case, names: Names, now: number): string {
  if (found.lost) return 'Send someone else'
  if (found.group === 'answer' && found.request) {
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
  const troubled = useTroubled(now)
  const problemOf = ({ id, teams }: Case) => {
    const troubles = troubled.find((one) => one.id === id)?.troubles
    return troubles ? headline(troubles, teams, names) : null
  }
  return (
    <>
      {cases.every((entry) => entry.group === 'past') && (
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
                selected={entry.id === selectedId}
                row={{
                  ...entry,
                  when: ago(entry.at, now),
                  note: caseLine(entry, names, now),
                  problem: entry.group === 'past' ? null : problemOf(entry),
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

  return (
    <ListLayout
      list={(desktop || !id) && <CaseList cases={cases} selectedId={id} />}
      map={
        ((desktop && !id) || wide) && (
          <Suspense>
            <IncidentMap pins={cases} selectedId={id} townId={homeTown} />
          </Suspense>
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
