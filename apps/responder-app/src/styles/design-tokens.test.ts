import { describe, expect, it } from 'vitest'
import css from './design-tokens.css?raw'

const colorsOf = (block: string) =>
  Object.fromEntries(
    [...block.matchAll(/--([a-z-]+): (#[0-9a-f]{6});/g)].map(([, name = '', hex = '']) => [
      name,
      hex,
    ]),
  )
const [, night = '', sun = ''] = css.split('color-scheme:')
const LOOKS = { night: colorsOf(night), sun: { ...colorsOf(night), ...colorsOf(sun) } }

function light(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(one = '', other = ''): number {
  const [bright = 0, dark = 0] = [light(one), light(other)].sort((a, b) => b - a)
  return (bright + 0.05) / (dark + 0.05)
}

// Quiet must never become hard to read, with rain on the glass or the sun on it.
describe.each(Object.entries(LOOKS))('the colors for %s', (_, colors) => {
  it.each([
    ['text', 'base'],
    ['text', 'raised'],
    ['text', 'danger-tint'],
    ['text', 'info-tint'],
    ['text', 'warn-tint'],
    ['soft', 'card'],
    ['on-go', 'go'],
    ['on-look', 'look'],
    ['warn', 'card'],
    ['text', 'play-tint'],
  ])('%s can be read on %s', (letters, under) => {
    expect(contrast(colors[letters], colors[under])).toBeGreaterThanOrEqual(7)
  })

  it.each(['line', 'danger-line', 'info-line', 'go'])(
    'the edge of a button is seen: %s',
    (edge) => {
      expect(contrast(colors[edge], colors.card)).toBeGreaterThanOrEqual(3)
    },
  )

  it('practice is seen as practice', () => {
    expect(contrast(colors.play, colors['play-tint'])).toBeGreaterThanOrEqual(4.5)
  })

  it('an SOS that was not sent can be read', () => {
    expect(contrast(colors['on-danger'], colors.danger)).toBeGreaterThanOrEqual(5.5)
  })
})
