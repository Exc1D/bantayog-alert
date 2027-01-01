import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
  useOutletContext,
} from 'react-router-dom'
import { useAccount } from './data/account'
import { PRACTICE_JOB } from './data/job'
import { Interrupts } from './job/Interrupts'
import { JobPage, SosPage } from './job/JobPage'
import { useLanguage } from './lib/language'
import { LoginPage } from './pages/LoginPage'
import { TotpEnrollmentPage } from './pages/TotpEnrollmentPage'
import { PracticeLayout } from './practice/PracticeLayout'
import { PracticeJobPage, PracticePage, PracticeSosPage } from './practice/PracticePage'
import { AfterPage } from './screens/AfterPage'
import { AroundPage } from './screens/AroundPage'
import { Gate } from './screens/Gate'
import { MePage } from './screens/MePage'
import { NowPage } from './screens/NowPage'
import { ReportPage } from './screens/ReportPage'
import { SignedIn } from './screens/SignedIn'
import { WarningsPage } from './screens/WarningsPage'

function Protected() {
  const account = useAccount()
  if (account.state !== 'in') return <Gate state={account.state} />
  // A new person gets a new app: nothing of the one before stays on the screen.
  return (
    <SignedIn key={account.uid} uid={account.uid}>
      <Interrupts>
        <Outlet context={account.uid} />
      </Interrupts>
    </SignedIn>
  )
}

const useUid = () => useOutletContext<string>()
const Now = () => <NowPage uid={useUid()} />
const Me = () => <MePage uid={useUid()} />

function SecondStep() {
  const { state } = useAccount()
  if (state === 'out') return <Navigate to="/login" replace />
  return state === 'in' ? <Navigate to="/" replace /> : <TotpEnrollmentPage />
}

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/totp-enroll', element: <SecondStep /> },
  {
    element: <Protected />,
    children: [
      { path: '/', element: <Now /> },
      {
        element: <PracticeLayout />,
        children: [
          { path: '/practice', element: <PracticePage /> },
          { path: `/dispatches/${PRACTICE_JOB}`, element: <PracticeJobPage /> },
          { path: `/dispatches/${PRACTICE_JOB}/sos`, element: <PracticeSosPage /> },
        ],
      },
      { path: '/dispatches/:dispatchId', element: <JobPage /> },
      { path: '/dispatches/:dispatchId/sos', element: <SosPage /> },
      { path: '/report', element: <ReportPage /> },
      { path: '/around', element: <AroundPage /> },
      { path: '/alerts', element: <WarningsPage /> },
      { path: '/me', element: <Me /> },
      { path: '/after', element: <AfterPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

export function AppRouter() {
  // Drawn again from the start when the language changes: words are read once.
  return <RouterProvider key={useLanguage()} router={router} />
}
