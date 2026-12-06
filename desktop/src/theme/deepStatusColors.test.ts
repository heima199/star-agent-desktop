import { describe, expect, it } from 'vitest'

import css from './globals.css?raw'

/**
 * 「全局的彩色都要深彩色，不要浅色彩色」: the ink themes' status colors were
 * washed-out pastels — the tool row's +7 / −1 read as mint #8CC292 and salmon
 * #E8806A. They are saturated hues now; contrast.test.ts still holds every one
 * of them to AA on its grounds.
 */
const INK_THEMES = ['dark', 'black', 'ink-blue'] as const
const STATUS_TOKENS = [
  '--cc-ok', '--cc-ok-ink',
  '--cc-wn', '--cc-wn-ink',
  '--cc-er', '--cc-er-ink',
  '--cc-info', '--cc-info-ink',
  '--cc-teal',
] as const
const MIN_SATURATION = 0.6

/** The theme's own palette block: the one that defines --cc-ok, not the shared selector list. */
function paletteBlock(theme: string): string {
  const pattern = new RegExp(`\\n\\[data-theme="${theme}"\\] \\{([^}]*)\\}`, 'g')
  for (const match of css.replace(/\r\n/g, '\n').matchAll(pattern)) {
    if (/\n\s*--cc-ok:/.test(match[1]!)) return match[1]!
  }
  throw new Error(`no palette block for ${theme}`)
}

function hslSaturation(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16)
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) => c / 255)
  const max = Math.max(...channels)
  const min = Math.min(...channels)
  const lightness = (max + min) / 2
  if (max === min) return 0
  return (max - min) / (1 - Math.abs(2 * lightness - 1))
}

describe('ink theme status colors', () => {
  it.each(INK_THEMES)('are deep, saturated hues in %s', (theme) => {
    const block = paletteBlock(theme)
    const pastel = STATUS_TOKENS.flatMap((token) => {
      const value = block.match(new RegExp(`${token}:\\s*(#[0-9A-Fa-f]{6});`))?.[1]
      if (!value) throw new Error(`${theme} lacks ${token}`)
      const saturation = hslSaturation(value)
      return saturation < MIN_SATURATION ? [`${token} ${value} (${saturation.toFixed(2)})`] : []
    })
    expect(pastel).toEqual([])
  })
})
