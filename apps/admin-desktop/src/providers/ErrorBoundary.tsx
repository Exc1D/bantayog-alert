import { Component, type ReactNode } from 'react'
import { Button } from '../ui/ui'

const RETRY_MS = 5_000

interface Props {
  children: ReactNode
  /** What broke, in words for whoever is on duty. */
  title: string
  hint?: string
  /** The address of the page. The trouble of one page never follows to another. */
  where?: string
}

/**
 * Keeps trouble in one part of the page: whatever breaks inside, the SOS bar and
 * the menu around it stay. Nobody may be watching, so it opens again by itself.
 */
export class ErrorBoundary extends Component<Props, { broken: boolean }> {
  override state = { broken: false }
  private retry: ReturnType<typeof setTimeout> | undefined

  static getDerivedStateFromError() {
    return { broken: true }
  }

  override componentDidCatch(error: Error, { componentStack }: { componentStack?: string | null }) {
    console.error(`[broken] ${this.props.title}`, error, componentStack)
    clearTimeout(this.retry)
    this.retry = setTimeout(this.openAgain, RETRY_MS)
  }

  override componentDidUpdate(before: Props) {
    if (this.state.broken && before.where !== this.props.where) this.openAgain()
  }

  override componentWillUnmount() {
    clearTimeout(this.retry)
  }

  private openAgain = () => {
    clearTimeout(this.retry)
    this.setState({ broken: false })
  }

  override render() {
    if (!this.state.broken) return this.props.children
    return (
      <div role="alert" className="grid h-full flex-1 place-items-center p-6 text-center">
        <div className="max-w-md">
          <p className="text-[18px] font-bold">{this.props.title}</p>
          <p className="mb-4 mt-1 text-soft">{this.props.hint} It opens again by itself.</p>
          <Button onClick={this.openAgain}>Open it now</Button>
        </div>
      </div>
    )
  }
}

/**
 * A window lies over the page, so a broken one is closed. It must never take the
 * SOS bar and the menu along.
 */
export class WindowGuard extends Component<
  { children: ReactNode; onBroken: () => void },
  { broken: boolean }
> {
  override state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  override componentDidCatch(error: Error, { componentStack }: { componentStack?: string | null }) {
    console.error('[broken] a window', error, componentStack)
    this.props.onBroken()
  }

  override render() {
    return this.state.broken ? null : this.props.children
  }
}

/** A map that breaks never takes the button to send help along. */
export const MapGuard = ({ children }: { children: ReactNode }) => (
  <ErrorBoundary title="The map stopped working." hint="Everything else still works.">
    {children}
  </ErrorBoundary>
)
