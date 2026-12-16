import { AppRoutes } from './routes.js'
import { VersionGate } from './components/VersionGate.js'
import { useOutboxDrainer } from './hooks/useOutboxDrainer.js'
import { OutboxSentToast } from './components/OutboxSentToast.js'

export function App() {
  // Queued reports must keep sending after the submit screen is closed.
  useOutboxDrainer()

  return (
    <VersionGate>
      <AppRoutes />
      <OutboxSentToast />
    </VersionGate>
  )
}
