// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { WORKSPACE_BROWSER_PARTITION } from '../../src/lib/workspace/browserGuestContract'
import {
  migrateAppDataFoldersAtStartup,
  migrateBrowserPartitionAtStartup,
  partitionDirName,
} from './appDataMigration'

// 「配置目录 cc-haha 改名并迁移数据」: the host renames the folders older builds
// named after the upstream project, before the server or any session uses them.
const roots: string[] = []
function tempDir(name: string): string {
  const root = mkdtempSync(path.join(tmpdir(), `${name}-`))
  roots.push(root)
  return root
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('startup folder migration', () => {
  it('moves the built-in browser partition, cookies and all, to the renamed partition', () => {
    const userData = tempDir('user-data')
    const legacy = path.join(userData, 'Partitions', 'cc-haha-browser-app')
    mkdirSync(path.join(legacy, 'Network'), { recursive: true })
    writeFileSync(path.join(legacy, 'Network', 'Cookies'), 'session=1')
    const log: string[] = []

    expect(migrateBrowserPartitionAtStartup(userData, message => log.push(message))).toEqual({ status: 'renamed' })

    expect(partitionDirName(WORKSPACE_BROWSER_PARTITION)).toBe('star-agent-browser-app')
    expect(readFileSync(path.join(userData, 'Partitions', 'star-agent-browser-app', 'Network', 'Cookies'), 'utf8')).toBe('session=1')
    expect(existsSync(legacy)).toBe(false)
    expect(log).toEqual(['[desktop] workspace browser partition: renamed to the new name'])
  })

  it('renames the app folder in the config and userData directories, and says nothing when there is none', () => {
    const configDir = tempDir('config')
    const userData = tempDir('user-data')
    mkdirSync(path.join(configDir, 'cc-haha', 'star'), { recursive: true })
    writeFileSync(path.join(configDir, 'cc-haha', 'star', 'session.json'), '{"token":"t"}')
    mkdirSync(path.join(userData, 'cc-haha', 'public-access'), { recursive: true })
    const log: string[] = []

    const result = migrateAppDataFoldersAtStartup({ configDir, userDataDir: userData }, message => log.push(message))

    expect(result).toEqual({ config: { status: 'renamed' }, userData: { status: 'renamed' } })
    expect(readFileSync(path.join(configDir, 'star-agent', 'star', 'session.json'), 'utf8')).toBe('{"token":"t"}')
    expect(existsSync(path.join(userData, 'star-agent', 'public-access'))).toBe(true)
    expect(log).toHaveLength(2)

    log.length = 0
    expect(migrateAppDataFoldersAtStartup({ configDir, userDataDir: userData }, message => log.push(message)))
      .toEqual({ config: { status: 'none' }, userData: { status: 'none' } })
    expect(log).toEqual([])
  })

  it('handles a portable install whose data directory is the userData directory once', () => {
    const dir = tempDir('portable')
    mkdirSync(path.join(dir, 'cc-haha'))
    const result = migrateAppDataFoldersAtStartup({ configDir: dir, userDataDir: dir }, () => {})
    expect(result.config).toEqual({ status: 'renamed' })
    expect(result.userData).toBe(result.config)
  })
})
