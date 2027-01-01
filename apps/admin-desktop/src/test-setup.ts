/// <reference types="@testing-library/jest-dom" />
/**
 * Vitest setup file - runs before all tests
 * Import design tokens globally so tests can read CSS custom properties
 */
import './styles/design-tokens.css'
import { configure } from '@testing-library/react'
import { vi } from 'vitest'

// A whole screen can take longer than a second to appear on a busy test machine.
configure({ asyncUtilTimeout: 5_000 })

vi.mock('@bantayog/shared-ui', async () => {
  const actual = await vi.importActual('@bantayog/shared-ui')
  return {
    ...(actual as Record<string, unknown>),
    useAuth: vi.fn(() => ({
      user: null,
      claims: null,
      loading: false,
      signOut: vi.fn(),
      refreshClaims: vi.fn(),
    })),
  }
})
