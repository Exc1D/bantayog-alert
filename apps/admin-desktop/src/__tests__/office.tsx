import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Navigate, RouterProvider } from 'react-router-dom'
import type { useLive } from '../data/LiveData'
import type { Agency, HelpRequest, Incident, Responder, Team } from '../lib/incidents'
import type { Scope } from '../lib/scope'
import IncidentsScreen from '../screens/incidents/IncidentsScreen'
import OfficesScreen from '../screens/OfficesScreen'
import PublicScreen from '../screens/PublicScreen'
import RespondersScreen from '../screens/RespondersScreen'
import { Shell } from '../screens/Shell'
import TownsScreen from '../screens/TownsScreen'
import { NoticesProvider } from '../ui/Notices'

export const MIN = 60_000

export const incident = (change: Partial<Incident> = {}): Incident => ({
  id: 'i1',
  type: 'fire',
  severity: 'medium',
  status: 'new',
  townId: 'daet',
  town: 'Daet',
  barangay: 'Barangay II',
  description: 'May sunog sa likod ng palengke.',
  reportedAt: Date.now() - MIN,
  changedAt: Date.now() - MIN,
  isPublic: false,
  place: { lat: 14.1125, lng: 122.955 },
  ...change,
})

export const team = (change: Partial<Team> = {}): Team => ({
  dispatchId: 'd1',
  incidentId: 'i1',
  status: 'pending',
  responderUid: 'ana',
  agencyId: 'bfp',
  townId: 'daet',
  // Before anything that a test lets them say, also when the clock moves in between.
  sentAt: Date.now() - 1_000,
  changedAt: Date.now(),
  answerBy: Date.now() + 5 * MIN,
  alertReached: true,
  photos: [],
  ...change,
})

export const person = (uid: string, change: Partial<Responder> = {}): Responder => ({
  uid,
  name: `Responder ${uid}`,
  agencyId: 'bfp',
  townId: 'daet',
  availability: 'available',
  active: true,
  paused: false,
  canReceiveAlerts: true,
  lastSeenAt: Date.now(),
  phone: '+639175550111',
  skills: [],
  photos: [],
  ...change,
})

export const request = (change: Partial<HelpRequest> = {}): HelpRequest => ({
  id: 'q1',
  incidentId: 'i1',
  townId: 'daet',
  agencyId: 'bfp',
  status: 'pending',
  message: 'One more truck please.',
  createdAt: Date.now() - MIN,
  expiresAt: Date.now() + 29 * MIN,
  incident: {
    type: 'fire',
    severity: 'high',
    town: 'Daet',
    barangay: 'Barangay II',
    description: 'May sunog.',
    reportedAt: Date.now() - 2 * MIN,
    lifeSafety: { trapped: true, injured: false, peopleNeedingHelp: 2 },
  },
  ...change,
})

type Live = ReturnType<typeof useLive>

const AGENCIES = new Map<string, Agency>([
  ['bfp', { id: 'bfp', name: 'Bureau of Fire Protection', code: 'BFP' }],
  ['pnp', { id: 'pnp', name: 'Philippine National Police', code: 'PNP' }],
])

export function live(
  scope: Scope,
  data: Partial<
    Pick<
      Live,
      | 'incidents'
      | 'writtenAfter'
      | 'teams'
      | 'responders'
      | 'requests'
      | 'sos'
      | 'stale'
      | 'townsSeen'
      | 'agenciesSeen'
      | 'agencies'
      | 'ready'
      | 'notes'
      | 'setNotes'
      | 'line'
    >
  >,
): Live {
  const teams = data.teams ?? []
  const responders = data.responders ?? [person('ana'), person('ben')]
  const { requests = [], sos = [] } = data
  return {
    scope,
    incidents: [],
    writtenAfter: [],
    notes: [],
    setNotes: () => undefined,
    stale: false,
    ready: true,
    line: { heardAt: Date.now(), down: false },
    townsSeen: { daet: Date.now(), labo: Date.now() },
    agenciesSeen: { bfp: Date.now(), pnp: Date.now() },
    agencies: AGENCIES,
    ...data,
    teams,
    responders,
    requests,
    sos,
    around: (id) => ({
      teams: teams.filter((one) => one.incidentId === id),
      requests: requests.filter((one) => one.incidentId === id),
      sos: sos.filter((one) => one.incidentId === id),
    }),
    teamsOn: (id) => teams.filter((one) => one.incidentId === id),
    responder: (uid) => responders.find((one) => one.uid === uid),
  }
}

export const TOWN: Scope = { level: 'town', uid: 'a', townId: 'daet' }
export const AGENCY: Scope = { level: 'agency', uid: 'a', agencyId: 'bfp', townId: 'daet' }
export const PROVINCE: Scope = { level: 'province', uid: 'a' }

/** Opens the real screens at a path, as a signed-in admin sees them. */
export function open(path: string) {
  const router = createMemoryRouter(
    [
      {
        element: (
          <NoticesProvider>
            <Shell />
          </NoticesProvider>
        ),
        children: [
          { path: '/incidents/:id?', element: <IncidentsScreen /> },
          { path: '/responders', element: <RespondersScreen /> },
          { path: '/public', element: <PublicScreen /> },
          { path: '/towns', element: <TownsScreen /> },
          { path: '/offices', element: <OfficesScreen /> },
          { path: '*', element: <Navigate to="/incidents" replace /> },
        ],
      },
    ],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
  return { user: userEvent.setup(), router }
}
