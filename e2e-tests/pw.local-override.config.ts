import base from './playwright.config'
import { devices } from '@playwright/test'
export default {
  ...base,
  webServer: undefined,
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], launchOptions: { executablePath: '/opt/pw-browsers/chromium' } },
    },
  ],
}
