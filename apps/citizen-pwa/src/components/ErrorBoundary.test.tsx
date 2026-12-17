import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ErrorBoundary } from './ErrorBoundary'
import { setLanguage } from '../hooks/useLanguage.js'

function Boom(): never {
  throw new Error('render failed')
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    // React and the boundary both log the caught error; keep the output clean.
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    setLanguage('en')
  })

  it('keeps the way to emergency help open when the app crashes', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911')
    expect(screen.getByRole('button', { name: 'Go to Home' })).toBeInTheDocument()
  })

  it('says it in Filipino', () => {
    setLanguage('fil')
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveAttribute('lang', 'fil')
    expect(screen.getByRole('heading', { name: 'Nagkaproblema ang app' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tumawag sa 911' })).toHaveAttribute('href', 'tel:911')
  })
})
