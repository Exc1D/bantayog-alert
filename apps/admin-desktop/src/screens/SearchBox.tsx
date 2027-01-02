import { useId, useMemo, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Building2,
  Camera,
  ListChecks,
  LogOut,
  Megaphone,
  Radio,
  Search,
  User,
  Video,
  type LucideIcon,
} from 'lucide-react'
import { useLive } from '../data/LiveData'
import { useLook, useNames } from '../data/useLook'
import { useReportsOf } from '../data/useReportsOf'
import { useNow } from '../data/useNow'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { matches } from '../lib/find'
import {
  agencyCode,
  byDanger,
  DONE_STATUSES,
  hasCamera,
  type HelpRequest,
  type Team,
  type What,
} from '../lib/incidents'
import { TOWNS, townName } from '../lib/scope'
import { GROUPS } from '../lib/troubles'
import { DANGER, ago, doneStatus, phoneNumber, placeLine, typeName } from '../lib/words'
import { TypeIcon } from '../ui/ui'
import { NAV, useOffice } from './office'
import { toMobile } from './people/person'

interface Found {
  key: string
  kind:
    | 'Go to'
    | 'This number'
    | 'Incidents'
    | 'Responders'
    | 'Agencies'
    | 'Towns'
    | 'Cameras'
    | 'Photos'
  title: string
  detail: string
  /** Everything it can be found by. */
  words: string
  icon: LucideIcon | { type: string; severity: 'high' | 'medium' | 'low'; partial?: boolean }
  open: () => void
}

const SHOWN = 9

/** Both ways to type a number: 0917… and +63917… */
const digits = (phone = '') => `${phone} ${phoneNumber(phone).replaceAll(' ', '')}`

const NO_CAMERA: Omit<Found, 'open'> = {
  ...{ key: 'cameras', kind: 'Cameras', icon: Video, title: 'No camera is on now' },
  detail: 'Only a responder on a job can turn it on',
  words: 'camera video live watch',
}

/** What people outside show the office: cameras that are on, and the photos they sent. */
function useEyes(): Found[] {
  const { teams, responders } = useLive()
  const names = useNames()
  const navigate = useNavigate()
  const now = useNow(60_000)
  return useMemo(() => {
    const cameras = teams.filter(hasCamera).map((team): Found => {
      const about = team.incident
        ? `${typeName(team.incident.type)}, ${placeLine(team.incident)}`
        : 'On now'
      return {
        ...{ key: team.dispatchId, kind: 'Cameras', icon: Video, detail: about },
        title: `Camera of ${names.team(team)}`,
        words: `camera video live watch ${names.team(team)} ${about}`,
        open: () => void navigate(`/incidents/${team.incidentId}#camera-${team.dispatchId}`),
      }
    })
    const photos = [
      ...teams.map((team) => ({ name: names.team(team), photos: team.photos })),
      ...responders,
    ].flatMap((from) => from.photos.map((photo) => ({ ...photo, name: from.name })))
    return [
      ...cameras,
      ...photos
        .sort((a, b) => b.at - a.at)
        .map(
          ({ id, incidentId, name, at }): Found => ({
            ...{ key: id, kind: 'Photos', icon: Camera, detail: ago(at, now) },
            title: `Photo from ${name}`,
            words: `photo picture image ${name}`,
            open: () => void navigate(`/incidents/${incidentId}#${id}`),
          }),
        ),
      // So that Find never answers "camera" with nothing.
      ...(cameras.length > 0 ? [] : [NO_CAMERA]).map((none) => ({
        ...none,
        open: () => void navigate('/responders'),
      })),
      {
        ...{ key: 'photos', kind: 'Photos', icon: Camera, title: 'Photos from callers' },
        detail: 'Open an incident. They stand below what the caller wrote',
        words: 'photo picture image caller',
        open: () => void navigate('/incidents'),
      },
    ]
  }, [teams, responders, names, navigate, now])
}

/** Long enough that it is no house number or year. */
const PART_OF_NUMBER = /^\s*\+?(?:\d[\s()-]*){5,}$/

/** "I have reported already." A whole number finds what it reported, also what is finished. */
function useCaller(typed: string): { calls: Found[]; says: string | null } {
  const navigate = useNavigate()
  const now = useNow(60_000)
  const { scope } = useLive()
  const phone = toMobile(typed)
  const { isAsked, reports, failing, where } = useReportsOf(phone)
  if (!isAsked) {
    const isPart = scope.level !== 'agency' && phone === null && PART_OF_NUMBER.test(typed)
    return { calls: [], says: isPart ? 'Write all 11 digits of the number.' : null }
  }
  if (!reports) {
    const says = failing
      ? 'We could not check this number. Trying again…'
      : 'Looking who reported with this number…'
    return { calls: [], says }
  }
  const calls = reports.map((incident): Found => {
    const isDone = DONE_STATUSES.includes(incident.status)
    return {
      ...{ key: incident.id, kind: 'This number', words: '' },
      title: `${typeName(incident.type)}, ${placeLine(incident)}`,
      detail: `${isDone ? doneStatus(incident.status) : 'Open'} · reported ${ago(incident.reportedAt, now)}`,
      icon: { type: incident.type, severity: incident.severity },
      open: () => void navigate(`/incidents/${incident.id}`),
    }
  })
  if (calls.length > 0) return { calls, says: null }
  const elsewhere = where && ' It can be in another town: ask the province.'
  return { calls, says: `Nobody${where} reported with this number.${elsewhere}` }
}

interface Case {
  incidentId: string
  incident: What
  when: string
  said: string
}

/** What an agency works on: the town asked for help, or sent their people without asking. */
function casesOf(teams: Team[], requests: HelpRequest[], now: number): Case[] {
  const sent = teams.flatMap(({ incident, incidentId, sentAt }): Case[] =>
    incident ? [{ incident, incidentId, when: `Sent ${ago(sentAt, now)}`, said: '' }] : [],
  )
  const asked = requests.flatMap(({ incident, incidentId, createdAt }): Case[] => {
    if (!incident) return []
    const when = `Asked ${ago(createdAt, now)}`
    return [{ incident, incidentId, when, said: incident.description }]
  })
  return [...new Map([...sent, ...asked].map((one) => [one.incidentId, one])).values()]
}

function useEverything(onSignOut: () => void): Found[] {
  const { scope, incidents, teams, responders, agencies, requests } = useLive()
  const { warnPublic } = useOffice()
  const navigate = useNavigate()
  const now = useNow(60_000)
  const look = useLook(now)
  return useMemo(() => {
    const go = (path: string) => () => void navigate(path)
    const pages: Found[] = NAV[scope.level].map(({ to, label, Icon }) => ({
      key: to,
      kind: 'Go to',
      title: label,
      detail: 'Page',
      words: label,
      icon: Icon,
      open: go(to),
    }))
    if (scope.level !== 'agency') {
      pages.push({
        key: 'warn',
        kind: 'Go to',
        title: 'Warn the public',
        detail: 'Send a warning to citizens',
        words: 'warn public alert declare warning evacuate lumikas babala',
        icon: Megaphone,
        open: () => {
          warnPublic()
        },
      })
      const sections = [
        [
          'shelters',
          'Where people can go',
          'evacuation centers shelters open full school gym lumikas evacuate',
        ],
        ['hotline', 'Phone numbers', 'town hotline emergency contact police fire hospital'],
        [
          'posts',
          'Community posts',
          'hide post feed author write rumour fake news true flagged pin stop ban person',
        ],
        ['warnings', 'Warnings sent', 'alerts retire'],
        ['map', 'On the citizens’ map', 'public incidents take down'],
      ] as const
      for (const [id, title, words] of sections) {
        pages.push({
          key: id,
          kind: 'Go to',
          title,
          detail: 'Public info',
          words: `${title} ${words}`,
          icon: Megaphone,
          open: go(`/public?show=${id}`),
        })
      }
    }
    pages.push({
      ...{ key: 'pause', kind: 'Go to', icon: User, title: 'Pause or remove a responder' },
      detail: 'Open the person, then “Account”',
      words: 'pause stop remove block account responder password',
      open: go('/responders'),
    })
    pages.push({
      ...{ key: 'add', kind: 'Go to', icon: User, title: 'Add a responder' },
      detail: 'On the page Responders',
      words: 'add new responder person team member account create',
      open: go('/responders'),
    })
    pages.push({
      ...{
        key: 'radio',
        kind: 'Go to',
        icon: Radio,
        title: 'Write down what a team said by radio',
      },
      detail: 'Open the incident. It stands with the team',
      words: 'radio walkie team said yes no arrived finished done need more help cannot',
      open: go('/incidents'),
    })
    pages.push({
      ...{ key: 'finished', kind: 'Go to', icon: ListChecks, title: 'Finished incidents' },
      detail: 'At the end of the list, “Show finished incidents”',
      words: 'finished closed done old incidents history spreadsheet',
      open: go('/incidents'),
    })
    pages.push({
      key: 'out',
      kind: 'Go to',
      title: 'Sign out',
      detail: 'Leave this computer',
      words: 'sign out log out exit',
      icon: LogOut,
      open: onSignOut,
    })
    const open: Found[] = [...incidents].sort(byDanger).map((incident) => {
      const group = GROUPS.find(({ id }) => id === look(incident).group)
      return {
        key: incident.id,
        kind: 'Incidents',
        title: `${typeName(incident.type)}, ${placeLine(incident)}`,
        detail: `${incident.partial ? 'Getting the details…' : DANGER[incident.severity]} · ${group?.title ?? ''} · ${ago(incident.reportedAt, now)}`,
        words: `${typeName(incident.type)} ${incident.type} ${placeLine(incident)} ${incident.landmark ?? ''} ${incident.description} ${incident.id}`,
        icon: {
          type: incident.type,
          severity: incident.severity,
          partial: incident.partial ?? false,
        },
        open: go(`/incidents/${incident.id}`),
      }
    })
    const asked: Found[] =
      scope.level === 'agency'
        ? casesOf(teams, requests, now).map(({ incident, incidentId, when, said }) => ({
            key: incidentId,
            kind: 'Incidents',
            title: `${typeName(incident.type)}, ${placeLine(incident)}`,
            detail: `${DANGER[incident.severity]} · ${when}`,
            words: `${typeName(incident.type)} ${placeLine(incident)} ${incident.landmark ?? ''} ${said}`,
            icon: { type: incident.type, severity: incident.severity },
            open: go(`/incidents/${incidentId}`),
          }))
        : []
    const people: Found[] = responders.map((responder) => {
      const code = agencyCode(agencies.get(responder.agencyId), responder.agencyId)
      return {
        key: responder.uid,
        kind: 'Responders',
        title: responder.name,
        detail: `${code} · ${townName(responder.townId)}`,
        words: `${responder.name} ${code} ${townName(responder.townId)} ${digits(responder.phone)}`,
        icon: User,
        open: go(`/responders?find=${encodeURIComponent(responder.name)}`),
      }
    })
    const canAdd = scope.level === 'province'
    const offices = [...agencies.values()]
      .filter(({ phone }) => phone ?? canAdd)
      .map(
        (agency): Found => ({
          ...{ key: agency.id, kind: 'Agencies', icon: Building2, title: agency.name },
          detail: agency.phone ? `Call ${phoneNumber(agency.phone)}` : 'No phone number here yet',
          words: `${agency.name} ${agencyCode(agency, agency.id)} ${digits(agency.phone)} agency phone number call`,
          open: () => {
            if (agency.phone) window.location.href = `tel:${agency.phone}`
            else void navigate('/offices')
          },
        }),
      )
    const towns: Found[] =
      scope.level === 'province'
        ? TOWNS.map((town) => ({
            key: town.id,
            kind: 'Towns',
            title: town.label,
            detail: 'Its open incidents',
            words: town.label,
            icon: Building2,
            open: go(`/incidents?town=${town.id}`),
          }))
        : []
    return [...open, ...asked, ...people, ...towns, ...pages, ...offices]
  }, [
    scope,
    incidents,
    teams,
    look,
    responders,
    agencies,
    requests,
    now,
    navigate,
    warnPublic,
    onSignOut,
  ])
}

export default function SearchBox({
  onClose,
  onSignOut,
}: {
  onClose: () => void
  onSignOut: () => void
}) {
  const [typed, setTyped] = useState('')
  const [at, setAt] = useState(0)
  const everything = [...useEverything(onSignOut), ...useEyes()]
  const box = useFocusTrap(onClose)
  const id = useId()
  // Before anything is typed, the pages are the most useful thing to offer.
  const { calls, says } = useCaller(typed)
  const others = typed.trim()
    ? everything.filter(({ words }) => matches(words, typed.trim()))
    : everything.filter(({ kind }) => kind === 'Go to')
  const found = [...calls, ...others].slice(0, SHOWN)

  const choose = (item: Found | undefined) => {
    if (!item) return
    onClose()
    item.open()
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setAt((at + step + found.length) % Math.max(1, found.length))
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      choose(found[at])
    }
  }

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-[1200] flex justify-center bg-black/70 px-3 pt-[8dvh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label="Find anything"
        className="flex h-fit max-h-[80dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={20} className="text-quiet" aria-hidden="true" />
          <input
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-activedescendant={found[at] ? `${id}-${String(at)}` : undefined}
            aria-label="Find an incident, a person, a town or a page"
            placeholder="Fire in Daet, a name, a phone number…"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value)
              setAt(0)
            }}
            onKeyDown={onKeyDown}
            className="h-14 min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-quiet"
          />
        </div>
        <ul id={`${id}-list`} role="listbox" aria-label="Found" className="overflow-y-auto p-2">
          {found.length === 0 && (
            <li className="px-3 py-6 text-center text-soft">
              {says ??
                'Nothing found. Finished incidents are under Incidents, “Show finished incidents”.'}
            </li>
          )}
          {found.map((item, i) => (
            // The keyboard works through the box above, as in any combobox.
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={`${item.kind}-${item.key}`}
              id={`${id}-${String(i)}`}
              role="option"
              aria-selected={i === at}
              onMouseEnter={() => {
                setAt(i)
              }}
              onClick={() => {
                choose(item)
              }}
              className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-lg px-3 ${i === at ? 'bg-raised' : ''}`}
            >
              {'type' in item.icon ? (
                <TypeIcon {...item.icon} size={34} />
              ) : (
                <item.icon size={20} className="mx-[7px] shrink-0 text-soft" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{item.title}</span>
                <span className="block truncate text-[13px] text-quiet">{item.detail}</span>
              </span>
              <span className="text-[13px] text-quiet">{item.kind}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
