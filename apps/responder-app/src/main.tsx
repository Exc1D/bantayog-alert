import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/globals.css'
import './styles/design-tokens.css'
import App from './App.js'
import { guardTaps } from './components/ui'
import { restoreLook } from './lib/look'

restoreLook()
guardTaps()

const rootEl = document.getElementById('root')
if (!rootEl) throw new Error('#root element not found')

// It rings this phone, and opens the app without signal.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((err: unknown) => {
    console.error('[sw] not registered', err)
  })
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
