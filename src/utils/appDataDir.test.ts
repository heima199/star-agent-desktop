import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  APP_DATA_DIR_NAME,
  appDataDirName,
  LEGACY_APP_DATA_DIR_NAME,
  migrateLegacyAppDataDir,
  migrateLegacyFolder,
  resolveAppDataDir,
} from './appDataDir.js'
import { mapRelocatedAttachmentPath } from './storageRelocations.js'

// 「配置目录 cc-haha 改名并迁移数据」: the app folder is star-agent now; an older
// install's cc-haha folder keeps being used until the desktop host renames it.
const roots: string[] = []
function configDir(): string {
  const root = mkdtempSync(join(tmpdir(), 'app-data-dir-'))
  roots.push(root)
  return root
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function seedLegacy(root: string): void {
  const legacy = join(root, LEGACY_APP_DATA_DIR_NAME)
  mkdirSync(join(legacy, 'db'), { recursive: true })
  mkdirSync(join(legacy, 'star', 'outputs'), { recursive: true })
  writeFileSync(join(legacy, 'providers.json'), '{"activeId":"p1","providers":[{"id":"p1"}]}')
  writeFileSync(join(legacy, 'settings.json'), '{"env":{"ANTHROPIC_BASE_URL":"http://127.0.0.1:1"}}')
  writeFileSync(join(legacy, 'db', 'index-v1.sqlite'), 'sqlite bytes')
  writeFileSync(join(legacy, 'star', 'session.json'), '{"token":"t"}')
  writeFileSync(join(legacy, 'star', 'outputs', 'image.png'), 'png')
}

describe('app data folder name', () => {
  test('is star-agent on a fresh install and while both folders exist', () => {
    const root = configDir()
    expect(appDataDirName(root)).toBe(APP_DATA_DIR_NAME)
    mkdirSync(join(root, LEGACY_APP_DATA_DIR_NAME))
    mkdirSync(join(root, APP_DATA_DIR_NAME))
    expect(resolveAppDataDir(root)).toBe(join(root, 'star-agent'))
  })

  test('stays on the old cc-haha folder until it has been renamed', () => {
    const root = configDir()
    seedLegacy(root)
    expect(appDataDirName(root)).toBe(LEGACY_APP_DATA_DIR_NAME)
    expect(resolveAppDataDir(root)).toBe(join(root, 'cc-haha'))
  })
})

describe('migrateLegacyAppDataDir', () => {
  test('renames an older install folder as a whole, keeping every file', () => {
    const root = configDir()
    seedLegacy(root)

    expect(migrateLegacyAppDataDir(root)).toEqual({ status: 'renamed' })

    expect(existsSync(join(root, 'cc-haha'))).toBe(false)
    const current = join(root, 'star-agent')
    expect(readFileSync(join(current, 'providers.json'), 'utf8')).toContain('"activeId":"p1"')
    expect(readFileSync(join(current, 'settings.json'), 'utf8')).toContain('ANTHROPIC_BASE_URL')
    expect(readFileSync(join(current, 'db', 'index-v1.sqlite'), 'utf8')).toBe('sqlite bytes')
    expect(readFileSync(join(current, 'star', 'session.json'), 'utf8')).toBe('{"token":"t"}')
    expect(resolveAppDataDir(root)).toBe(current)
  })

  test('does nothing without an old folder, and nothing the second time', () => {
    const root = configDir()
    expect(migrateLegacyAppDataDir(root)).toEqual({ status: 'none' })
    seedLegacy(root)
    migrateLegacyAppDataDir(root)
    expect(migrateLegacyAppDataDir(root)).toEqual({ status: 'none' })
  })

  test('merges into an existing new folder without overwriting anything in it', () => {
    const root = configDir()
    seedLegacy(root)
    const current = join(root, 'star-agent')
    mkdirSync(current)
    writeFileSync(join(current, 'providers.json'), '{"activeId":"newer"}')

    const result = migrateLegacyAppDataDir(root)

    expect(result).toEqual({ status: 'merged', moved: expect.arrayContaining(['settings.json', 'db', 'star']), kept: ['providers.json'] })
    expect(readFileSync(join(current, 'providers.json'), 'utf8')).toBe('{"activeId":"newer"}')
    expect(readFileSync(join(current, 'db', 'index-v1.sqlite'), 'utf8')).toBe('sqlite bytes')
    // The conflicting copy is kept where it was, not deleted.
    expect(readFileSync(join(root, 'cc-haha', 'providers.json'), 'utf8')).toContain('"activeId":"p1"')
  })

  test('removes the old folder once everything in it has moved', () => {
    const root = configDir()
    seedLegacy(root)
    mkdirSync(join(root, 'star-agent'))
    expect(migrateLegacyAppDataDir(root)).toMatchObject({ status: 'merged', kept: [] })
    expect(existsSync(join(root, 'cc-haha'))).toBe(false)
  })

  test('leaves the old folder in place and in use when the rename is refused', () => {
    const root = configDir()
    seedLegacy(root)
    const result = migrateLegacyFolder(join(root, 'cc-haha'), join(root, 'missing-parent', 'star-agent'))
    expect(result.status).toBe('deferred')
    expect(readFileSync(join(root, 'cc-haha', 'providers.json'), 'utf8')).toContain('"activeId":"p1"')
    expect(resolveAppDataDir(root)).toBe(join(root, 'cc-haha'))
  })
})

describe('paths older records still name', () => {
  test('resolve into the renamed folder, and stay put while the old folder is in use', () => {
    const output = '/home/u/.claude/cc-haha/star/outputs/image.png'
    expect(mapRelocatedAttachmentPath(output, '/home/u/.claude', [], 'darwin', 'star-agent'))
      .toBe('/home/u/.claude/star-agent/star/outputs/image.png')
    expect(mapRelocatedAttachmentPath(output, '/home/u/.claude', [], 'darwin', 'cc-haha')).toBe(output)
    expect(mapRelocatedAttachmentPath('/home/u/.claude/projects/p/a.png', '/home/u/.claude', [], 'darwin', 'star-agent'))
      .toBe('/home/u/.claude/projects/p/a.png')
  })

  test('match the old folder name case-insensitively on Windows, and follow a moved data directory', () => {
    expect(mapRelocatedAttachmentPath('C:\\Users\\u\\.claude\\CC-HAHA\\generated-images\\s\\a.png', 'C:\\Users\\u\\.claude', [], 'win32', 'star-agent'))
      .toBe('C:\\Users\\u\\.claude\\star-agent\\generated-images\\s\\a.png')
    expect(mapRelocatedAttachmentPath('C:\\old\\cc-haha\\generated-images\\s\\a.png', 'D:\\data', ['C:\\old'], 'win32', 'star-agent'))
      .toBe('D:\\data\\star-agent\\generated-images\\s\\a.png')
  })
})
