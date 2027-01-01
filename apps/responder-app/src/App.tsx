import { useEffect } from 'react'
import { AuthProvider } from '@bantayog/shared-ui'
import { auth } from './app/firebase'
import { VersionGate } from './components/VersionGate'
import { allowSound } from './lib/alarm'
import { AppRouter } from './routes'

export default function App() {
  useEffect(allowSound, [])
  return (
    <VersionGate>
      <AuthProvider auth={auth}>
        <AppRouter />
      </AuthProvider>
    </VersionGate>
  )
}
