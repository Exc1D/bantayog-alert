import { AppRoutes } from './routes.js'
import { VersionGate } from './components/VersionGate.js'
import { useOutboxDrainer } from './hooks/useOutboxDrainer.js'
import { Toast } from './components/Toast.js'
import { useOutboxSentToast } from './hooks/useOutboxSentToast.js'

export function App() {
  // Queued reports must keep sending after the submit screen is closed.
  useOutboxDrainer()
  useOutboxSentToast()

  return (
    <VersionGate>
      <AppRoutes />
      <Toast />
    </VersionGate>
  )
}
