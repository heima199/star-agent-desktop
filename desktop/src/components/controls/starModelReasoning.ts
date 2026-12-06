import { OFFICIAL_MODELS } from '../../constants/modelCatalog'
import { OPENAI_OFFICIAL_MODELS } from '../../constants/openaiOfficialProvider'
import { GROK_OFFICIAL_MODELS } from '../../constants/grokOfficialProvider'
import type { ModelInfo, ReasoningEffortLevel } from '../../types/settings'
import {
  MODEL_REASONING_EFFORTS,
  isOpenAIReasoningModel,
  resolveModelReasoningProfile,
} from '../../../../src/shared/modelReasoning'

export type StarModelEfforts = {
  supportedReasoningEfforts: ReasoningEffortLevel[]
  defaultReasoningEffort?: ReasoningEffortLevel
  /** Where the levels came from; `none` means no source declares any. */
  source: 'official-catalog' | 'claude-code' | 'family-registry' | 'openai-responses' | 'none'
}

const OFFICIAL_CATALOG: readonly ModelInfo[] = [
  ...OFFICIAL_MODELS,
  ...OPENAI_OFFICIAL_MODELS,
  ...GROK_OFFICIAL_MODELS,
]

function canonicalOrder(levels: readonly ReasoningEffortLevel[]): ReasoningEffortLevel[] {
  return MODEL_REASONING_EFFORTS.filter(level => levels.includes(level))
}

function normalizeId(modelId: string): string {
  return modelId.trim().replace(/\[1m\]$/i, '').toLowerCase()
}

/**
 * The Claude ids Claude Code itself lists as effort-capable
 * (`modelSupportsEffort` / `modelSupportsXHighEffort` / `modelSupportsMaxEffort`
 * in `src/utils/effort.ts`). Only consulted for STAR ids the shipped Claude
 * catalog does not declare levels for (e.g. `claude-opus-4-6`).
 */
function claudeCodeEfforts(id: string): ReasoningEffortLevel[] | undefined {
  if (!id.startsWith('claude-')) return undefined
  const has = (...parts: string[]) => parts.some(part => id.includes(part))
  const effort = has('opus-4-5', 'opus-4-6', 'opus-4-7', 'opus-4-8', 'opus-5', 'sonnet-4-6', 'sonnet-5', 'haiku-5', 'fable-5', 'mythos-5', 'mythos-preview')
  if (!effort) return []
  const xhigh = has('opus-4-7', 'opus-4-8', 'opus-5', 'sonnet-5', 'haiku-5', 'fable-5', 'mythos-5')
  const max = has('opus-4-6', 'opus-4-7', 'opus-4-8', 'opus-5', 'sonnet-4-6', 'sonnet-5', 'haiku-5', 'fable-5', 'mythos-5', 'mythos-preview')
  return MODEL_REASONING_EFFORTS.filter(level => (
    (level !== 'xhigh' || xhigh) && (level !== 'max' || max)
  ))
}

/**
 * Reasoning levels of a STAR chat model. The STAR catalog itself carries no
 * reasoning metadata (only `capability`, e.g. `chat,vision`), so this reads the
 * capability data the app already ships, in order: the official Claude /
 * ChatGPT / Grok catalogs, Claude Code's own Claude allowlists, the shared
 * family registry (DeepSeek V4, Kimi, GLM, MiniMax), and OpenAI Responses
 * models. A model none of them describe (MiMo, Gemini, ...) gets no levels
 * rather than the five-level generic guess.
 */
export function resolveStarModelEfforts(modelId: string): StarModelEfforts {
  const id = normalizeId(modelId)
  const official = OFFICIAL_CATALOG.find(model => model.id.toLowerCase() === id)
  if (official?.supportedReasoningEfforts) {
    const supported = canonicalOrder(official.supportedReasoningEfforts)
    return {
      supportedReasoningEfforts: supported,
      ...(official.defaultReasoningEffort && supported.includes(official.defaultReasoningEffort)
        ? { defaultReasoningEffort: official.defaultReasoningEffort }
        : {}),
      source: 'official-catalog',
    }
  }

  const claude = claudeCodeEfforts(id)
  if (claude) return { supportedReasoningEfforts: claude, source: 'claude-code' }

  const profile = resolveModelReasoningProfile(id)
  if (profile && profile.family !== 'generic') {
    return {
      supportedReasoningEfforts: canonicalOrder(profile.supportedReasoningEfforts),
      ...(profile.defaultReasoningEffort ? { defaultReasoningEffort: profile.defaultReasoningEffort } : {}),
      source: 'family-registry',
    }
  }

  // Claude Code treats an OpenAI Responses model missing from its catalog as
  // supporting every level (`entry?.supportedReasoningEfforts.includes(...) ?? true`).
  if (isOpenAIReasoningModel(id)) {
    return { supportedReasoningEfforts: [...MODEL_REASONING_EFFORTS], source: 'openai-responses' }
  }

  return { supportedReasoningEfforts: [], source: 'none' }
}

/**
 * The supported level nearest to `requested` on the low→max scale; a tie
 * goes to the lower (cheaper, faster) level.
 */
export function closestSupportedEffort(
  requested: ReasoningEffortLevel,
  supported: readonly ReasoningEffortLevel[],
): ReasoningEffortLevel | undefined {
  if (supported.includes(requested)) return requested
  const target = MODEL_REASONING_EFFORTS.indexOf(requested)
  let best: ReasoningEffortLevel | undefined
  let bestDistance = Number.POSITIVE_INFINITY
  for (const level of MODEL_REASONING_EFFORTS) {
    if (!supported.includes(level)) continue
    const distance = Math.abs(MODEL_REASONING_EFFORTS.indexOf(level) - target)
    if (distance < bestDistance) {
      best = level
      bestDistance = distance
    }
  }
  return best
}
