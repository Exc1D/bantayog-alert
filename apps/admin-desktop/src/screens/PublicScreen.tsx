import { useCallback, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { collection, or, query, where } from 'firebase/firestore'
import { Megaphone } from 'lucide-react'
import { warningName } from '@bantayog/shared-validators'
import { db } from '../app/firebase'
import { endWarning } from '../data/actions'
import { useFlagged } from '../data/useCommunity'
import { useLive } from '../data/LiveData'
import { useLiveQuery } from '../data/useLiveQuery'
import { useNow } from '../data/useNow'
import { useMyTowns } from '../data/useMyTowns'
import type { Incident } from '../lib/incidents'
import { townName } from '../lib/scope'
import { factsOf, headlineOf, toWarning, townsLine, type Warning } from '../lib/warnings'
import { ago, placeLine, typeName } from '../lib/words'
import { Button, Dialog, DialogButtons, Page, Tag, TextArea } from '../ui/ui'
import { Nothing } from './Nothing'
import { useWindow } from '../ui/useWindow'
import { OffMapDialog } from './incidents/dialogs'
import { useOffice } from './office'
import { ChangeWarning } from './public/ChangeWarning'
import { Item, ShowHide } from './public/Item'
import { Numbers } from './public/Numbers'
import { PhonesInTown } from './public/PhonesThatRing'
import { Posts } from './public/Posts'
import { useSendAndRing } from './public/useSendAndRing'
import { Roads } from './public/Roads'
import { Shelters } from './public/Shelters'

const TABS = [
  { id: 'warnings', label: 'Warnings' },
  { id: 'shelters', label: 'Where to go' },
  { id: 'roads', label: 'Closed roads' },
  { id: 'map', label: 'Citizens’ map' },
  { id: 'posts', label: 'Community posts' },
  { id: 'hotline', label: 'Phone numbers' },
] as const

const inTown = (townId: string) => where(`municipalityScope.${townId}`, '==', true)

const hasEnded = (warning: Warning, now: number) =>
  warning.shown && !warning.wasEnded && warning.endsAt > 0 && warning.endsAt < now

/** People had to leave because of these. */
const LEAVE: readonly string[] = [
  'evacuation_order',
  'preemptive_evacuation',
  'tsunami',
  'tsunami_warning',
  'storm_surge',
  'storm_surge_warning',
]

/** One danger is over, and another still keeps the same people away from home. */
const stillAway = (over: Warning, all: Warning[], now: number) =>
  all.find(
    ({ id, hazard, shown, wasEnded, endsAt, townIds }) =>
      id !== over.id &&
      shown &&
      !wasEnded &&
      !(endsAt > 0 && endsAt < now) &&
      LEAVE.includes(hazard) &&
      townIds.some((town) => over.townIds.includes(town)),
  )

/** The danger has passed. People who left their home have to hear that too. */
function EndDialog({
  warning,
  away,
  onClose,
}: {
  warning: Warning
  /** What still keeps the same people away from home. */
  away: Warning | undefined
  onClose: () => void
}) {
  const over = warning.wasEnded ? 'It was already ended.' : null
  const { act, busy, isOver } = useWindow(onClose, over)
  const sendAndRing = useSendAndRing()
  const [message, setMessage] = useState('')
  if (isOver) return null
  return (
    <Dialog title="Is the danger over?" onClose={onClose}>
      <p className="mb-3 whitespace-pre-wrap text-soft">“{warning.message}”</p>
      <TextArea
        label="What must people know now?"
        placeholder={away ? 'The rain has stopped.' : 'The water has gone down. You can go home.'}
        maxLength={500}
        value={message}
        onChange={(e) => {
          setMessage(e.target.value)
        }}
      />
      {away && (
        <p className="mt-3 rounded-lg bg-warn/15 p-3" role="note">
          <strong>Do not send people home yet.</strong> “{warningName(away.hazard, 'en')}” is still
          on in{' '}
          {away.townIds
            .filter((id) => warning.townIds.includes(id))
            .map(townName)
            .join(', ')}
          . Until you end it too, the app there keeps telling people not to go home.
        </p>
      )}
      <p className="mt-3 text-[14px] text-soft">
        The warning ends now, and phones with alerts turned on get this message.
      </p>
      <DialogButtons missing={message.trim() === '' && 'Write what people must know.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={message.trim() === ''}
          onClick={() => {
            void sendAndRing(
              'People were told that it is over.',
              (action) => act(action, 'People were told that it is over.', 'It was already ended.'),
              () => endWarning(warning.id, message),
            )
          }}
        >
          Tell people it is over
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function useWarnings() {
  const towns = useMyTowns()
  return useLiveQuery(
    'alerts',
    // Naming the towns is what lets the rules allow hidden warnings too.
    () => query(collection(db, 'alerts'), or(...towns.map(inTown))),
    toWarning,
  )
}

function Warnings({ items, ready }: { items: Warning[]; ready: boolean }) {
  const { warnPublic } = useOffice()
  const now = useNow(60_000)
  const towns = useMyTowns()
  const [ending, setEnding] = useState<Warning>()
  const [changing, setChanging] = useState<Warning>()
  const close = useCallback(() => {
    setEnding(undefined)
    setChanging(undefined)
  }, [])
  // A warning that also covers another town is for the province to end.
  const canEnd = ({ shown, wasEnded, townIds }: Warning) =>
    shown && !wasEnded && townIds.every((id) => towns.includes(id))
  // Still on every phone after it ended: those need a decision first.
  const sorted = [...items].sort(
    (a, b) => Number(hasEnded(b, now)) - Number(hasEnded(a, now)) || b.sentAt - a.sentAt,
  )
  return (
    <>
      <Button
        look="stop"
        className="mb-4 w-full sm:hidden"
        onClick={() => {
          warnPublic()
        }}
      >
        <Megaphone size={18} aria-hidden="true" /> Warn the public
      </Button>
      <PhonesInTown />
      {ready && sorted.length === 0 && <Nothing title="No warnings sent." />}
      <ul className="space-y-3">
        {sorted.map((warning) => (
          <Item
            key={warning.id}
            title={headlineOf(warning.hazard, warning.details)}
            meta={`${townsLine(warning.townIds)} · ${warning.details.changedAt === undefined ? 'sent' : 'changed'} ${ago(warning.sentAt, now)}`}
            body={warning.message}
            facts={factsOf(warning.details)}
            shown={warning.shown}
            tag={
              warning.wasEnded ? (
                <Tag>It is over</Tag>
              ) : hasEnded(warning, now) ? (
                <Tag tone="warn">Its end time has passed. Is it over?</Tag>
              ) : null
            }
          >
            {canEnd(warning) && (
              <Button
                look={hasEnded(warning, now) ? 'act' : 'plain'}
                aria-label={`It is over: ${warning.message}`}
                onClick={() => {
                  setEnding(warning)
                }}
              >
                It is over
              </Button>
            )}
            {canEnd(warning) && (
              <Button
                aria-label={`Change: ${warning.message}`}
                onClick={() => {
                  setChanging(warning)
                }}
              >
                Change
              </Button>
            )}
            <ShowHide
              surface="alerts"
              id={warning.id}
              shown={warning.shown}
              about={warning.message}
            />
          </Item>
        ))}
      </ul>
      {changing && (
        <ChangeWarning
          warning={items.find(({ id }) => id === changing.id) ?? changing}
          onClose={close}
        />
      )}
      {ending && (
        <EndDialog
          warning={items.find(({ id }) => id === ending.id) ?? ending}
          away={stillAway(ending, items, now)}
          onClose={close}
        />
      )}
    </>
  )
}

function OnMap() {
  const { incidents } = useLive()
  const now = useNow(60_000)
  const [asking, setAsking] = useState<Incident>()
  const shown = incidents
    .filter((incident) => incident.isPublic)
    .sort((a, b) => b.reportedAt - a.reportedAt)
  const close = useCallback(() => {
    setAsking(undefined)
  }, [])
  return (
    <>
      {shown.length === 0 && (
        <Nothing title="No open incident is on the citizens’ map.">
          When you confirm a report, tick “Also show it on the citizens’ map”.
        </Nothing>
      )}
      <ul className="space-y-3">
        {shown.map((incident) => (
          <Item
            key={incident.id}
            title={typeName(incident.type)}
            meta={`${placeLine(incident)} · ${ago(incident.reportedAt, now)}`}
            body={incident.description}
            shown
          >
            <Button
              onClick={() => {
                setAsking(incident)
              }}
            >
              Take off the map
            </Button>
            <Link
              to={`/incidents/${incident.id}`}
              className="inline-flex min-h-11 items-center px-3 font-semibold text-info underline"
            >
              Open the incident
            </Link>
          </Item>
        ))}
      </ul>
      {asking && (
        <OffMapDialog
          incident={incidents.find(({ id }) => id === asking.id) ?? asking}
          onClose={close}
        />
      )}
    </>
  )
}

export default function PublicScreen() {
  const [params, setParams] = useSearchParams()
  const warnings = useWarnings()
  const now = useNow(60_000)
  const ended = warnings.items.filter((warning) => hasEnded(warning, now)).length
  const flagged = useFlagged().length
  const tab = TABS.find(({ id }) => id === params.get('show')) ?? TABS[0]
  return (
    <Page title="Public info" hint="Everything citizens can see, and how to change it.">
      <div
        role="tablist"
        aria-label="Public info"
        className="mb-5 flex flex-wrap border-b border-line"
      >
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab.id === id}
            aria-controls="public-panel"
            onClick={() => {
              setParams({ show: id }, { replace: true })
            }}
            className={`min-h-12 whitespace-nowrap border-b-2 px-4 font-semibold ${tab.id === id ? 'border-info text-ink' : 'border-transparent text-soft hover:text-ink'}`}
          >
            {label}
            {id === 'warnings' && ended > 0 && (
              <span className="ml-2">
                <Tag tone="warn">{ended} ended, still shown</Tag>
              </span>
            )}
            {id === 'posts' && flagged > 0 && (
              <span className="ml-2">
                <Tag tone="warn">{flagged} flagged</Tag>
              </span>
            )}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="public-panel" aria-labelledby={`tab-${tab.id}`}>
        {tab.id === 'warnings' && <Warnings items={warnings.items} ready={warnings.ready} />}
        {tab.id === 'map' && <OnMap />}
        {tab.id === 'posts' && <Posts />}
        {tab.id === 'shelters' && <Shelters />}
        {tab.id === 'roads' && <Roads />}
        {tab.id === 'hotline' && <Numbers />}
      </div>
    </Page>
  )
}
