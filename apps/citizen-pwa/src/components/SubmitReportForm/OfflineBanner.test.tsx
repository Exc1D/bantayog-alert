import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { setLanguage } from '../../hooks/useLanguage.js'
import { MAX_RETRIES } from '../../hooks/useSubmissionMachine.js'
import { OfflineBanner } from './OfflineBanner.js'
import { StaleDraftBanner } from './StaleDraftBanner.js'

describe('submission banners', () => {
  afterEach(() => {
    setLanguage('en')
  })

  it('counts retry attempts in English', () => {
    render(<OfflineBanner state="failed_retryable" retryCount={2} />)
    expect(screen.getByRole('status')).toHaveTextContent(
      new RegExp(`Send failed — retrying…\\s*\\(attempt 2/${String(MAX_RETRIES)}\\)`),
    )
  })

  it('speaks Filipino when Filipino is chosen', () => {
    setLanguage('fil')
    render(<OfflineBanner state="queued" retryCount={0} />)
    expect(screen.getByRole('status')).toHaveTextContent('Offline — ipapadala kapag may koneksyon')
  })

  it('warns about a stale draft in Filipino', () => {
    setLanguage('fil')
    const updatedAt = Date.UTC(2026, 0, 1)
    render(<StaleDraftBanner updatedAt={updatedAt} now={updatedAt + 13 * 3600 * 1000} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/maaaring luma na ang lokasyon/i)
  })
})
