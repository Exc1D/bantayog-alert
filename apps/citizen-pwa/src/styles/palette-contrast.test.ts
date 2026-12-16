import { describe, expect, it } from 'vitest'
import tailwindConfig from '../../tailwind.config.cjs?raw'

// WCAG 2.1 SC 1.4.3: body text needs 4.5:1. These tokens are used as text
// (text-brand-500, text-surface-500) and as fills behind white text
// (bg-brand-500), so each must clear 4.5:1 against every light surface.
const TEXT_TOKENS = ['brand-600', 'brand-500', 'surface-500', 'surface-400'] as const
const LIGHT_SURFACES = ['#ffffff', 'surface-50', 'surface-100'] as const
const AA_BODY_TEXT = 4.5

// Read from the Tailwind config, the source of the text-*/bg-* classes.
// (vitest strips CSS, so design-tokens.css cannot be read here.)
function readToken(name: string): string {
  const [group, shade] = name.split('-')
  const block = new RegExp(`${group ?? ''}:\\s*\\{([^}]*)\\}`).exec(tailwindConfig)?.[1] ?? ''
  const match = new RegExp(`(?:^|\\s)${shade ?? ''}:\\s*'(#[0-9a-fA-F]{6})'`).exec(block)
  if (!match?.[1]) throw new Error(`tailwind.config.cjs has no ${name}`)
  return match[1].toLowerCase()
}

function resolveColor(nameOrHex: string): string {
  return nameOrHex.startsWith('#') ? nameOrHex : readToken(nameOrHex)
}

function relativeLuminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

describe('citizen palette contrast', () => {
  for (const token of TEXT_TOKENS) {
    for (const surface of LIGHT_SURFACES) {
      it(`${token} on ${surface} meets AA body text`, () => {
        const ratio = contrastRatio(readToken(token), resolveColor(surface))
        expect(ratio).toBeGreaterThanOrEqual(AA_BODY_TEXT)
      })
    }
  }
})
