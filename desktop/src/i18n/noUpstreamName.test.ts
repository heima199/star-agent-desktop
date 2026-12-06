// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { en } from './locales/en'
import { zh } from './locales/zh'
import { zh as zhTW } from './locales/zh-TW'
import { jp } from './locales/jp'
import { kr } from './locales/kr'

/**
 * 「全局不允许出现github.com/NanmiCoder/cc-haha和cc-haha的标识」: this app is built
 * on the open-source cc-haha project, and its name and repository used to show
 * through — 设置 → 终端 said star-agent was "formerly claude-haha", 诊断 listed
 * the cc-haha-* storage keys, the provider page printed ~/.claude/cc-haha/…,
 * and the 使用统计 card linked github.com/NanmiCoder/cc-haha.
 *
 * Internal identifiers (the config folder, storage keys, environment variable
 * names) are not text the user reads and are not checked here.
 */
const UPSTREAM_NAME = /cc-?haha|claude-?haha|nanmicoder/i

const LOCALES = { en, zh, 'zh-TW': zhTW, jp, kr } as Record<string, Record<string, string>>

/** Shipped TypeScript under `directory`: no tests, no node_modules. */
function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' || entry.name === '__tests__' ? [] : sourceFiles(full)
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : []
  })
}

describe('upstream project name', () => {
  it.each(Object.keys(LOCALES))('appears in no %s text', (locale) => {
    const leaks = Object.entries(LOCALES[locale]!).filter(([, value]) => UPSTREAM_NAME.test(value)).map(([key]) => key)
    expect(leaks).toEqual([])
  })

  it('names no upstream owner or repository in the app or host sources', () => {
    const desktopRoot = path.resolve(import.meta.dirname, '../..')
    const files = ['src', 'electron'].flatMap((dir) => sourceFiles(path.join(desktopRoot, dir)))
    const leaks = files.filter((file) => /nanmicoder/i.test(readFileSync(file, 'utf8')))
    expect(leaks.map((file) => path.relative(desktopRoot, file))).toEqual([])
  })
})
