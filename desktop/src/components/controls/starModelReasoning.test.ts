import { describe, expect, it } from 'vitest'

import { closestSupportedEffort, resolveStarModelEfforts } from './starModelReasoning'

describe('resolveStarModelEfforts', () => {
  it.each([
    ['gpt-5.5', ['low', 'medium', 'high', 'xhigh'], 'official-catalog'],
    ['gpt-6-astra', ['low', 'medium', 'high', 'xhigh', 'max'], 'official-catalog'],
    // The Grok catalog lists xhigh first; the result is in low → max order.
    ['grok-4.6', ['low', 'medium', 'high', 'xhigh'], 'official-catalog'],
    ['grok-4.5', ['low', 'medium', 'high'], 'official-catalog'],
    ['claude-opus-5-5', ['low', 'medium', 'high', 'xhigh', 'max'], 'official-catalog'],
    ['claude-opus-4-6', ['low', 'medium', 'high', 'max'], 'claude-code'],
    ['claude-sonnet-4-6', ['low', 'medium', 'high', 'max'], 'claude-code'],
    ['claude-haiku-4-5', [], 'claude-code'],
    ['deepseek-v4-pro', ['low', 'medium', 'high', 'xhigh', 'max'], 'family-registry'],
    ['gpt-6.2-sol', ['low', 'medium', 'high', 'xhigh', 'max'], 'openai-responses'],
    ['mimo-v2.6-flash', [], 'none'],
    ['gemini-4-neon', [], 'none'],
  ])('resolves %s', (id, levels, source) => {
    const result = resolveStarModelEfforts(id)
    expect(result.supportedReasoningEfforts).toEqual(levels)
    expect(result.source).toBe(source)
  })

  it('keeps the catalog default when the model declares one', () => {
    expect(resolveStarModelEfforts('gpt-6-astra').defaultReasoningEffort).toBe('low')
  })
})

describe('closestSupportedEffort', () => {
  it('keeps a supported level', () => {
    expect(closestSupportedEffort('medium', ['low', 'medium'])).toBe('medium')
  })

  it('moves to the nearest supported level', () => {
    expect(closestSupportedEffort('max', ['low', 'medium', 'high', 'xhigh'])).toBe('xhigh')
    expect(closestSupportedEffort('max', ['low', 'medium', 'high'])).toBe('high')
    expect(closestSupportedEffort('low', ['high', 'max'])).toBe('high')
  })

  it('breaks a tie toward the lower level', () => {
    expect(closestSupportedEffort('medium', ['low', 'high'])).toBe('low')
  })

  it('returns undefined when nothing is supported', () => {
    expect(closestSupportedEffort('high', [])).toBeUndefined()
  })
})
