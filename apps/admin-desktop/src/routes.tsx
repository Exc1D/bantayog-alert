import { useEffect, useMemo } from 'react'
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@bantayog/shared-ui'
import { LiveData, useLive } from './data/LiveData'
import { LoginPage } from './pages/LoginPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { ErrorBoundary } from './providers/ErrorBoundary'
import { scopeFrom } from './lib/scope'
// Everything is loaded before anyone signs in. A part that is only fetched when it
// is first opened cannot be opened without a line, or after a new version went out.
import IncidentsScreen from './screens/incidents/IncidentsScreen'
import { NAV } from './screens/office'
import { NotLoaded } from './screens/NotLoaded'
import OfficesScreen from './screens/OfficesScreen'
import PublicScreen from './screens/PublicScreen'
import RespondersScreen from './screens/RespondersScreen'
import { Shell } from './screens/Shell'
import TownsScreen from './screens/TownsScreen'
import { NoticesProvider } from './ui/Notices'
import { Button, Empty } from './ui/ui'

function NoAccess() {
  const { signOut } = useAuth()
  return (
    <main id="main-content" className="grid h-dvh place-items-center p-6">
      <Empty title="This account has no admin area.">
        <p className="mb-4">Ask your provincial super admin to set your town or agency.</p>
        <Button onClick={() => void signOut()}>Sign out</Button>
      </Empty>
    </main>
  )
}

const ASK_AGAIN_MS = 5_000

/** Until the server says what this account may do, nothing is known about it. */
function Opening() {
  const { loading, refreshClaims } = useAuth()
  useEffect(() => {
    if (loading) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let isOpen = true
    const askAgain = () => {
      timer = setTimeout(() => {
        void refreshClaims().finally(() => {
          if (isOpen) askAgain()
        })
      }, ASK_AGAIN_MS)
    }
    askAgain()
    return () => {
      isOpen = false
      clearTimeout(timer)
    }
  }, [loading, refreshClaims])
  return (
    <NoticesProvider>
      <div className="flex h-dvh flex-col">
        <NotLoaded doing="Opening…" onRetry={refreshClaims} />
      </div>
    </NoticesProvider>
  )
}

function SignedIn() {
  const { user, claims, loading } = useAuth()
  const scope = useMemo(() => (user ? scopeFrom(user.uid, claims) : null), [user, claims])
  if (loading || (user && !claims)) return <Opening />
  if (!user) return <Navigate to="/login" replace />
  if (!scope) return <NoAccess />
  return (
    <ErrorBoundary
      title="The app stopped working."
      hint="There may be reports you cannot see. Use radio or phone."
    >
      <NoticesProvider>
        {/* Another office starts empty. Nothing of the last one may stay. */}
        <LiveData key={JSON.stringify(scope)} scope={scope}>
          <Shell />
        </LiveData>
      </NoticesProvider>
    </ErrorBoundary>
  )
}

/** Shows a page only to the levels that have it in their menu. */
function Allowed() {
  const { scope } = useLive()
  const { pathname } = useLocation()
  const home = NAV[scope.level][0]?.to ?? '/incidents'
  if (!NAV[scope.level].some(({ to }) => pathname.startsWith(to)))
    return <Navigate to={home} replace />
  return (
    <ErrorBoundary
      title="This page stopped working."
      hint="The rest of the app still works."
      where={pathname}
    >
      <Outlet />
    </ErrorBoundary>
  )
}

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  {
    element: <SignedIn />,
    children: [
      // Bookmarks from the old app.
      { path: '/triage', element: <Navigate to="/incidents" replace /> },
      { path: '/map', element: <Navigate to="/incidents" replace /> },
      { path: '/dispatches', element: <Navigate to="/incidents" replace /> },
      { path: '/feed', element: <Navigate to="/public" replace /> },
      {
        element: <Allowed />,
        children: [
          { path: '/incidents/:id?', element: <IncidentsScreen /> },
          { path: '/responders', element: <RespondersScreen /> },
          { path: '/public', element: <PublicScreen /> },
          { path: '/towns', element: <TownsScreen /> },
          { path: '/offices', element: <OfficesScreen /> },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
])
