import { lazy, Suspense, useMemo } from 'react'
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@bantayog/shared-ui'
import { LiveData, useLive } from './data/LiveData'
import { LoginPage } from './pages/LoginPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { ErrorBoundary } from './providers/ErrorBoundary'
import { scopeFrom } from './lib/scope'
import { NAV } from './screens/office'
import { Shell } from './screens/Shell'
import { NoticesProvider } from './ui/Notices'
import { Button, Empty } from './ui/ui'

const IncidentsScreen = lazy(() => import('./screens/incidents/IncidentsScreen'))
const RespondersScreen = lazy(() => import('./screens/RespondersScreen'))
const PublicScreen = lazy(() => import('./screens/PublicScreen'))
const TownsScreen = lazy(() => import('./screens/TownsScreen'))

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

function SignedIn() {
  const { user, claims, loading } = useAuth()
  const scope = useMemo(() => (user ? scopeFrom(user.uid, claims) : null), [user, claims])
  if (loading) {
    return (
      <main id="main-content" className="grid h-dvh place-items-center text-soft">
        <p role="status">Opening…</p>
      </main>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  if (!scope) return <NoAccess />
  return (
    <ErrorBoundary>
      <NoticesProvider>
        <LiveData scope={scope}>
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
    <Suspense
      fallback={
        <main id="main-content" className="flex-1">
          <p role="status" className="sr-only">
            Opening…
          </p>
        </main>
      }
    >
      <Outlet />
    </Suspense>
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
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
])
