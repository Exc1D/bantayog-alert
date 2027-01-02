import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ShareTown } from './ShareTown.js'
import type { TownStatus } from './town-status.js'

const { drawTownCard, shareText } = vi.hoisted(() => ({
  drawTownCard: vi.fn(),
  shareText: vi.fn(),
}))
vi.mock('../../lib/town-card.js', () => ({ drawTownCard }))
vi.mock('../../lib/share-text.js', () => ({ shareText }))
vi.mock('../../hooks/useToast.js', () => ({ useToast: () => ({ toast: vi.fn() }) }))

const CHECKED_AT = new Date(2026, 6, 4, 9, 12).getTime()

function show(status: TownStatus, checkedAt: number | null = CHECKED_AT) {
  render(
    <header>
      <svg data-sky="day" />
      <svg className="bantay" />
      <ShareTown status={status} place="Daet" now={CHECKED_AT} checkedAt={checkedAt} />
    </header>,
  )
}

const quiet: TownStatus = { kind: 'quiet', alertElsewhere: null, noAllClear: null }

beforeEach(() => {
  vi.clearAllMocks()
  shareText.mockResolvedValue('shared')
})

describe('ShareTown', () => {
  it('sends the picture with what was true and when, and never calls a town safe', async () => {
    const picture = new File(['x'], 'town.jpg')
    drawTownCard.mockResolvedValue(picture)
    show(quiet)
    fireEvent.click(screen.getByRole('button', { name: 'Share this' }))
    await waitFor(() => {
      expect(shareText).toHaveBeenCalledWith(expect.any(String), picture)
    })
    const words = String(shareText.mock.calls[0]?.[0])
    expect(words).toContain('No active reports in Daet')
    expect(words).toContain('No reports does not mean no danger.')
    expect(words).toMatch(/Jul 4, 9:12/)
    expect(words).not.toMatch(/safe/i)
  })

  it('says where, for each kind of trouble', async () => {
    drawTownCard.mockResolvedValue(undefined)
    const report = (reportType: string, barangayId: string) => ({ reportType, barangayId })
    show({
      kind: 'active',
      isStale: false,
      alertElsewhere: null,
      incidents: [
        report('flood', 'Bagasbas'),
        report('flood', 'Lag-on'),
        report('landslide', 'unknown'),
      ],
    } as never)
    fireEvent.click(screen.getByRole('button', { name: 'Share this' }))
    await waitFor(() => {
      expect(shareText.mock.calls[0]?.[0]).toContain('Flood: Bagasbas, Lag-on\nLandslide\n')
    })
  })

  it('mentions an alert in the next town', async () => {
    drawTownCard.mockResolvedValue(undefined)
    show({ ...quiet, alertElsewhere: { title: 'Signal No. 3 over Basud' } as never })
    fireEvent.click(screen.getByRole('button', { name: 'Share this' }))
    await waitFor(() => {
      expect(shareText.mock.calls[0]?.[0]).toContain(
        'Official alert nearby: Signal No. 3 over Basud',
      )
    })
  })

  it('says that a picture of storm damage is not news of damage', async () => {
    drawTownCard.mockResolvedValue(undefined)
    show({
      kind: 'alert',
      others: [],
      alert: { title: 'Signal No. 4', body: 'Stay inside.', publishedAt: CHECKED_AT } as never,
      isEmergency: true,
      signal: 4,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Share this' }))
    await waitFor(() => {
      expect(drawTownCard).toHaveBeenCalledWith(
        expect.objectContaining({
          wind: expect.objectContaining({
            level: 4,
            title: 'What Signal No. 4 wind can do',
          }) as unknown,
        }),
      )
    })
  })

  it('still sends the words when the picture cannot be drawn', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    drawTownCard.mockRejectedValue(new Error('no canvas'))
    show(quiet)
    fireEvent.click(screen.getByRole('button', { name: 'Share this' }))
    await waitFor(() => {
      expect(shareText).toHaveBeenCalledWith(expect.stringContaining('Daet'), undefined)
    })
  })

  it('has nothing to send while the town could not be checked', () => {
    show({ kind: 'unknown' })
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
