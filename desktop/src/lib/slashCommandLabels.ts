import type { SlashCommandOption } from '../types/slashCommand'

/**
 * Chinese display names for slash commands, so `/star-capability-test` can be
 * shown as 「能力测试」 next to (or instead of) the raw command.
 *
 * A command's own description usually starts with its name ("STAR 能力测试：
 * 逐项测试…"); the part before the colon, minus the brand prefix, is the label.
 * The built-in STAR commands are listed too, so the label is known before any
 * session has loaded its command list (the new-task page).
 */
const BUILT_IN_LABELS: Record<string, string> = {
  'star-image': '绘图',
  'star-text-to-image': '文生图',
  'star-image-to-image': '图生图',
  'star-video': '视频',
  'star-text-to-video': '文生视频',
  'star-image-to-video': '图生视频',
  'star-video-to-video': '视频参考生成视频',
  'star-research': '联网研究',
  'star-web-search': '联网搜索',
  'star-paper-search': '学术论文搜索',
  'star-docs': '文档与多模态',
  'star-pdf': 'PDF 识别',
  'star-file-recognize': '文件识别',
  'star-vision': '多模态理解',
  'star-lab': '能力测试',
  'star-capability-test': '能力测试',
}

const learned = new Map<string, string>()

const HAN = /[㐀-鿿]/

/** The label a description carries: its text before the first colon, brand prefix dropped. Null when it has no Chinese name. */
export function labelFromDescription(description: string | undefined): string | null {
  if (!description) return null
  const head = description.split(/[：:]/, 1)[0]?.trim() ?? ''
  const label = head.replace(/^(STAR|PRIVO)\s+/i, '').trim()
  if (!label || label.length > 16 || !HAN.test(label)) return null
  return label
}

/** Remember the labels of a session's command list. */
export function rememberSlashCommandLabels(commands: readonly SlashCommandOption[]): void {
  for (const command of commands) {
    const label = labelFromDescription(command.description)
    if (label) learned.set(command.name.replace(/^\//, ''), label)
  }
}

/** The Chinese name of a slash command (with or without its leading `/`), or null. */
export function slashCommandLabel(name: string): string | null {
  const key = name.replace(/^\//, '')
  return learned.get(key) ?? BUILT_IN_LABELS[key] ?? null
}
