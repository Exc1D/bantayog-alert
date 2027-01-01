import { useCallback, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { collection, or, query, where } from 'firebase/firestore'
import { Eye, EyeOff, Megaphone, Phone } from 'lucide-react'
import { db } from '../app/firebase'
import { endWarning, showToCitizens } from '../data/actions'
import { useLive } from '../data/LiveData'
import { useLiveQuery } from '../data/useLiveQuery'
import { useNow } from '../data/useNow'
import { useTownContact, type TownContact } from '../data/useTownContact'
import { normalizeHotlineForm, validateHotlineForm } from '../lib/hotline-form'
import { callables } from '../services/callables'
import { toMillis, type Incident } from '../lib/incidents'
import { TOWNS, townName } from '../lib/scope'
import { ago, count, placeLine, typeName } from '../lib/words'
import { Button, Dialog, DialogButtons, Field, Page, Tag, TextArea } from '../ui/ui'
import { Nothing } from './Nothing'
import { useAction } from '../ui/Notices'
import { usePaused } from '../ui/usePaused'
import { useWindow } from '../ui/useWindow'
import { OffMapDialog } from './incidents/dialogs'
import { useOffice } from './office'

const TABS = [
  { id: 'warnings', label: 'Warnings' },
  { id: 'map', label: 'Citizens’ map' },
  { id: 'posts', label: 'Community posts' },
  { id: 'hotline', label: 'Hotline' },
] as const

interface Warning {
  id: string
  hazard: string
  message: string
  townIds: string[]
  sentAt: number
  endsAt: number
  /** Somebody said that it is over. */
  wasEnded: boolean
  shown: boolean
}

interface Post {
  id: string
  author: string
  body: string
  place: string
  hazard: string
  postedAt: number
  flags: number
  shown: boolean
}

const words = (value: unknown) => (typeof value === 'string' ? value : '')

function toWarning(id: string, data: Record<string, unknown>): Warning {
  const towns = data.affectedMunicipalityIds
  return {
    id,
    hazard: words(data.hazardType),
    message: words(data.message),
    townIds: Array.isArray(towns) ? towns.map(words) : [],
    sentAt: toMillis(data.publishedAt ?? data.declaredAt),
    endsAt: toMillis(data.effectiveUntil),
    wasEnded: typeof data.endedAt === 'number',
    shown: data.visibility === 'public',
  }
}

function toPost(id: string, data: Record<string, unknown>): Post {
  return {
    id,
    author: words(data.authorUid),
    body: words(data.body),
    hazard: words(data.hazardType),
    place: placeLine({
      barangay: words(data.barangayLabel),
      town: words(data.municipalityLabel) || townName(words(data.municipalityId)),
    }),
    postedAt: toMillis(data.createdAt),
    flags: typeof data.reportedCount === 'number' ? data.reportedCount : 0,
    shown: data.visibility === 'public',
  }
}

/** Something citizens can see, whether they see it now, and one button to change that. */
function Item({
  title,
  meta,
  body,
  shown,
  tag,
  children,
}: {
  title: string
  meta: string
  body: string
  shown: boolean
  tag?: ReactNode
  children: ReactNode
}) {
  return (
    <li className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-bold">{title}</p>
        <Tag tone={shown ? 'good' : 'quiet'}>
          {shown ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
          {shown ? 'Citizens see this' : 'Hidden'}
        </Tag>
        {tag}
      </div>
      <p className="mt-0.5 text-[14px] text-quiet">{meta}</p>
      <p className="mt-2 whitespace-pre-wrap">{body || 'No text.'}</p>
      <div className="mt-3 flex flex-wrap gap-2">{children}</div>
    </li>
  )
}

function ShowHide({
  surface,
  id,
  shown,
  about,
}: {
  surface: 'feed' | 'alerts'
  id: string
  shown: boolean
  about: string
}) {
  const [busy, run] = useAction()
  const [paused] = usePaused(String(shown))
  return (
    <Button
      busy={busy}
      paused={paused}
      aria-label={`${shown ? 'Hide from citizens' : 'Show again'}: ${about}`}
      onClick={() => {
        void run(
          () => showToCitizens(surface, id, !shown),
          shown ? 'Citizens no longer see it.' : 'Citizens can see it again.',
        )
      }}
    >
      {shown ? 'Hide from citizens' : 'Show again'}
    </Button>
  )
}

/** The towns this admin looks after. */
function useMyTowns(): string[] {
  const { scope } = useLive()
  return scope.level === 'town' ? [scope.townId] : TOWNS.map((town) => town.id)
}

const inTown = (townId: string) => where(`municipalityScope.${townId}`, '==', true)

const hasEnded = (warning: Warning, now: number) =>
  warning.shown && !warning.wasEnded && warning.endsAt > 0 && warning.endsAt < now

/** The danger has passed. People who left their home have to hear that too. */
function EndDialog({ warning, onClose }: { warning: Warning; onClose: () => void }) {
  const over = warning.wasEnded ? 'It was already ended.' : null
  const { act, busy, isOver } = useWindow(onClose, over)
  const [message, setMessage] = useState('')
  if (isOver) return null
  return (
    <Dialog title="Is the danger over?" onClose={onClose}>
      <p className="mb-3 whitespace-pre-wrap text-soft">“{warning.message}”</p>
      <TextArea
        label="What must people know now?"
        placeholder="The water has gone down. You can go home."
        maxLength={500}
        value={message}
        onChange={(e) => {
          setMessage(e.target.value)
        }}
      />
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
            void act(
              () => endWarning(warning.id, message),
              'People were told that it is over.',
              'It was already ended.',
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
  const close = useCallback(() => {
    setEnding(undefined)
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
      {ready && sorted.length === 0 && <Nothing title="No warnings sent." />}
      <ul className="space-y-3">
        {sorted.map((warning) => (
          <Item
            key={warning.id}
            title={typeName(warning.hazard)}
            meta={`${warning.townIds.length === TOWNS.length ? 'Whole province' : warning.townIds.map(townName).join(', ')} · sent ${ago(warning.sentAt, now)}`}
            body={warning.message}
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
            <ShowHide
              surface="alerts"
              id={warning.id}
              shown={warning.shown}
              about={warning.message}
            />
          </Item>
        ))}
      </ul>
      {ending && (
        <EndDialog warning={items.find(({ id }) => id === ending.id) ?? ending} onClose={close} />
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

function HideAllDialog({ posts, onClose }: { posts: Post[]; onClose: () => void }) {
  const already = 'They are already hidden.'
  const over = posts.length === 0 ? already : null
  const { act, busy, isOver } = useWindow(onClose, over)
  if (isOver) return null
  return (
    <Dialog title={`Hide ${count(posts.length, 'post')} from this person?`} onClose={onClose}>
      <p className="text-soft">You can show each post again later.</p>
      <DialogButtons>
        <Button onClick={onClose}>Keep them</Button>
        <Button
          look="stop"
          busy={busy}
          onClick={() => {
            void act(
              async () => {
                // One at a time: the server allows 60 changes a minute.
                for (const post of posts) await showToCitizens('feed', post.id, false)
              },
              'Hidden from citizens.',
              already,
            )
          }}
        >
          Hide them all
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function Posts() {
  const towns = useMyTowns()
  const now = useNow(60_000)
  const [author, setAuthor] = useState<string>()
  const { items, ready } = useLiveQuery(
    'posts',
    () => query(collection(db, 'situation_updates'), where('municipalityId', 'in', towns)),
    toPost,
  )
  // What citizens flagged comes first: that is what needs a decision.
  const sorted = [...items].sort((a, b) => b.flags - a.flags || b.postedAt - a.postedAt)
  const theirs = sorted.filter((post) => post.author === author && post.shown)
  const close = useCallback(() => {
    setAuthor(undefined)
  }, [])
  return (
    <>
      {ready && sorted.length === 0 && <Nothing title="No community posts yet." />}
      <ul className="space-y-3">
        {sorted.map((post) => (
          <Item
            key={post.id}
            title={typeName(post.hazard || 'other')}
            meta={`${post.place} · ${ago(post.postedAt, now)}`}
            body={post.body}
            shown={post.shown}
            tag={
              post.flags > 0 ? (
                <Tag tone="warn">{count(post.flags, 'citizen')} flagged this</Tag>
              ) : null
            }
          >
            <ShowHide surface="feed" id={post.id} shown={post.shown} about={post.body} />
            {post.author && post.shown && (
              <Button
                look="bare"
                onClick={() => {
                  setAuthor(post.author)
                }}
              >
                Hide everything from this person
              </Button>
            )}
          </Item>
        ))}
      </ul>
      {author && <HideAllDialog posts={theirs} onClose={close} />}
    </>
  )
}

/** What someone else changed since the window opened. */
function justChanged(before: TownContact, now: TownContact): string | null {
  if (now.hotline !== before.hotline)
    return `The hotline was just changed to ${now.hotline}. Look at it first.`
  return now.office === before.office
    ? null
    : `Who answers was just changed to “${now.office}”. Look at it first.`
}

function HotlineDialog({
  townId,
  contact,
  onClose,
}: {
  townId: string
  contact: TownContact
  onClose: () => void
}) {
  // An old window must never put an old number back.
  const [before] = useState(contact)
  const [office, setOffice] = useState(contact.office || `${townName(townId)} MDRRMO`)
  const [hotline, setHotline] = useState(contact.hotline)
  const { act, busy, isOver } = useWindow(onClose, justChanged(before, contact))
  const values = normalizeHotlineForm({ mdrrmoLabel: office, mdrrmoHotline: hotline })
  const missing = Object.values(validateHotlineForm(values))[0]
  const save = () =>
    callables.updateMunicipalityContact({
      municipalityId: townId,
      ...values,
      seen: { mdrrmoLabel: before.office, mdrrmoHotline: before.hotline },
    })
  if (isOver) return null
  return (
    <Dialog title={`Hotline of ${townName(townId)}`} onClose={onClose}>
      <div className="space-y-4">
        <Field
          label="Number"
          type="tel"
          autoComplete="off"
          hint="Call it yourself first. Citizens in danger will use it."
          value={hotline}
          onChange={(e) => {
            setHotline(e.target.value)
          }}
        />
        <Field
          label="Who answers?"
          value={office}
          onChange={(e) => {
            setOffice(e.target.value)
          }}
        />
      </div>
      <DialogButtons>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={missing !== undefined}
          onClick={() => {
            const mine = { office: values.mdrrmoLabel, hotline: values.mdrrmoHotline }
            void act(save, 'Saved. Citizens see it now.', justChanged(before, mine) ?? undefined)
          }}
        >
          Save
        </Button>
      </DialogButtons>
      {missing && hotline && <p className="mt-2 text-right text-[14px] text-warn">{missing}</p>}
    </Dialog>
  )
}

function HotlineRow({ townId }: { townId: string }) {
  const [editing, setEditing] = useState(false)
  const contact = useTownContact(townId)
  const close = useCallback(() => {
    setEditing(false)
  }, [])
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-panel px-4 py-3">
      <span className="min-w-0 flex-1 basis-40">
        <span className="block font-bold">{townName(townId)}</span>
        <span className={`tnum block ${contact && !contact.hotline ? 'text-warn' : 'text-[17px]'}`}>
          {contact ? contact.hotline || 'No number saved yet' : 'Loading…'}
        </span>
      </span>
      <Button
        disabled={!contact}
        onClick={() => {
          setEditing(true)
        }}
      >
        <Phone size={18} aria-hidden="true" /> {contact?.hotline ? 'Change' : 'Add'}
        <span className="sr-only"> the hotline of {townName(townId)}</span>
      </Button>
      {editing && contact && <HotlineDialog townId={townId} contact={contact} onClose={close} />}
    </li>
  )
}

function Hotline() {
  const towns = useMyTowns()
  return (
    <>
      <p className="mb-3 text-soft">
        Citizens are shown this number to call, above all when a report cannot be sent.
      </p>
      <ul className="space-y-2">
        {towns.map((townId) => (
          <HotlineRow key={townId} townId={townId} />
        ))}
      </ul>
    </>
  )
}

export default function PublicScreen() {
  const [params, setParams] = useSearchParams()
  const warnings = useWarnings()
  const now = useNow(60_000)
  const ended = warnings.items.filter((warning) => hasEnded(warning, now)).length
  const tab = TABS.find(({ id }) => id === params.get('show')) ?? TABS[0]
  return (
    <Page title="Public info" hint="Everything citizens can see, and how to change it.">
      <div
        role="tablist"
        aria-label="Public info"
        className="mb-5 flex overflow-x-auto border-b border-line"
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
          </button>
        ))}
      </div>
      <div role="tabpanel" id="public-panel" aria-labelledby={`tab-${tab.id}`}>
        {tab.id === 'warnings' && <Warnings items={warnings.items} ready={warnings.ready} />}
        {tab.id === 'map' && <OnMap />}
        {tab.id === 'posts' && <Posts />}
        {tab.id === 'hotline' && <Hotline />}
      </div>
    </Page>
  )
}
