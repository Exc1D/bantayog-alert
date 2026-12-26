import type { ReactNode } from 'react'
import { Component, type ErrorInfo } from 'react'
import { AlertTriangle, Phone } from 'lucide-react'
import { useLanguage } from '../hooks/useLanguage.js'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
}

// A crash can happen mid-emergency, so this screen keeps the call to 911 one
// tap away. A function component so it can follow the chosen language.
export function CrashScreen() {
  const { language, t } = useLanguage()
  return (
    <div
      lang={language}
      className="min-h-[100dvh] flex flex-col items-center justify-center bg-surface-100 px-4 text-center"
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
    >
      <AlertTriangle size={48} className="text-error-500 mb-4" />
      <h1 className="text-xl font-bold text-surface-900 mb-2">{t('crash.title')}</h1>
      <p className="text-sm text-surface-600 mb-6 max-w-md">{t('crash.body')}</p>
      <p className="text-sm font-semibold text-surface-900 mb-3 max-w-md">{t('wait.lifeThreat')}</p>
      <a
        href="tel:911"
        className="mb-3 inline-flex min-h-11 items-center gap-2 px-6 py-3 bg-danger-600 text-white rounded-lg font-bold no-underline"
      >
        <Phone size={18} aria-hidden="true" />
        {t('fast.call911')}
      </a>
      <button
        type="button"
        onClick={() => (window.location.href = '/')}
        className="min-h-11 px-6 py-3 bg-brand-600 text-white rounded-lg font-medium hover:bg-brand-700 transition-colors"
      >
        {t('common.goHome')}
      </button>
    </div>
  )
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  static getDerivedStateFromError(_error: Error): State {
    return { hasError: true }
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    // In production, log only the error name and message — component stack
    // can expose internal structure useful to attackers.
    if (import.meta.env.DEV) {
      console.error('ErrorBoundary caught:', error, errorInfo.componentStack)
    } else {
      console.error(`ErrorBoundary: ${error.name}: ${error.message}`)
    }
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return <CrashScreen />
    }

    return this.props.children
  }
}
