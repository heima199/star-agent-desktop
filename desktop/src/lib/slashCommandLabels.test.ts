import { describe, expect, it } from 'vitest'
import { labelFromDescription, rememberSlashCommandLabels, slashCommandLabel } from './slashCommandLabels'

describe('slash command labels', () => {
  it('knows the built-in STAR commands before any session loads', () => {
    expect(slashCommandLabel('/star-capability-test')).toBe('能力测试')
    expect(slashCommandLabel('star-web-search')).toBe('联网搜索')
  })

  it('takes the Chinese name from a description, without the brand prefix', () => {
    expect(labelFromDescription('STAR 能力测试：逐项测试联网搜索')).toBe('能力测试')
    expect(labelFromDescription('PRIVO 绘图: 文生图')).toBe('绘图')
    expect(labelFromDescription('Run the linter')).toBeNull()
  })

  it('learns labels from a session command list', () => {
    rememberSlashCommandLabels([{ name: 'weekly-report', description: '周报生成：汇总本周工作' }])
    expect(slashCommandLabel('/weekly-report')).toBe('周报生成')
    expect(slashCommandLabel('/unknown-cmd')).toBeNull()
  })
})
