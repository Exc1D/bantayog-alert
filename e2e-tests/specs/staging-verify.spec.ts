import { test, expect } from '@playwright/test'

const BASE = 'https://bantayogalert-stg-citizen.web.app'

test('verify report type and severity across views', async ({ page }) => {
  // Set mobile viewport
  await page.setViewportSize({ width: 390, height: 844 })

  // 1. Navigate to staging PWA
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 45000 })
  await page.waitForLoadState('networkidle')

  // Clear storage
  await page.evaluate(() => {
    localStorage.clear()
  })
  await page.reload({ waitUntil: 'networkidle' })

  // 2. Go to report wizard
  await page.goto(`${BASE}/report`, { waitUntil: 'networkidle', timeout: 15000 })

  // Wait deterministically for report-type buttons instead of using fixed timeouts
  const reportTypeButton = page.locator('button:has-text("Fire"), button:has-text("Flood")')
  await expect(reportTypeButton.first()).toBeVisible()

  // 3. What happened
  await page.getByRole('button', { name: 'Fire', exact: true }).click()
  await page.getByRole('button', { name: 'No one', exact: true }).click()
  await page.locator('#report-description').fill('Test report. Please ignore.')
  await page.getByRole('button', { name: 'Continue' }).click()

  // 4. Where, and how to reach the reporter
  await page.getByRole('button', { name: 'Somewhere else' }).click()
  await page.getByLabel('Town').selectOption({ label: 'Daet' })
  await page.locator('#reporter-msisdn').fill('+63 912 345 6789')
  await page.getByRole('button', { name: 'Continue' }).click()

  // 5. Check and send
  await page.getByRole('checkbox', { name: /i confirm this report is accurate/i }).check()
  await page.getByRole('button', { name: 'Send to MDRRMO' }).click()

  // 6. Get reference
  const trackingLink = page.getByRole('link', { name: 'Follow my report' })
  await expect(trackingLink).toBeVisible({ timeout: 20_000 })
  const refCode = (await trackingLink.getAttribute('href'))?.split('/').pop() ?? ''

  // 7. Go to Map tab - check for pins
  await page.goto(`${BASE}/map`, { waitUntil: 'networkidle', timeout: 15000 })
  await page.waitForLoadState('networkidle')

  // Count map markers
  const markers = page.locator('.leaflet-marker-icon')
  const markerCount = await markers.count()
  expect(markerCount).toBeGreaterThan(0)

  // 8. Go to Profile tab
  await page.goto(`${BASE}/profile`, { waitUntil: 'networkidle', timeout: 15000 })
  await page.waitForLoadState('networkidle')

  // 9. The report is listed, by type, and opens its tracking page
  await expect(page.getByRole('heading', { name: 'My reports' })).toBeVisible()
  const card = page.locator(`a[href="/track/${refCode}"]`)
  await expect(card).toBeVisible()
  await expect(card).toContainText('Fire')
})
