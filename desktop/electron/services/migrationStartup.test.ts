import { readFileSync } from 'node:fs'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

// Run the actual startup registration with isolated host/runtime dependencies.
// No Electron process, user configuration, providers or credentials are loaded.
async function startupFixture(failure?: 'recover' | 'validate' | 'rollback' | 'shutdown', recovered: 'validate' | 'none' = 'validate') {
  const desktopDir = path.basename(process.cwd()) === 'desktop' ? process.cwd() : path.join(process.cwd(), 'desktop')
  const source = readFileSync(path.join(desktopDir, 'electron/main.ts'), 'utf8')
  const start = source.indexOf('app.whenReady().then(async () => {')
  const end = source.indexOf("app.on('window-all-closed'", start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const calls: string[] = []
  const step = (name: string) => { calls.push(name) }
  const env: NodeJS.ProcessEnv = {}
  const migration = {
    async recover() { step('recover'); if (failure === 'recover') throw new Error('Missing target disk'); return recovered },
    async completeValidation() { step('complete') },
    async failValidation() { step('rollback'); if (failure === 'rollback') throw new Error('Original directory is unavailable') },
  }
  const runtime = {
    async startServer() { step('start'); expect(env.CC_HAHA_MIGRATION_VALIDATION === '1' || calls.includes('rollback')).toBe(true) },
    async validateMigrationStartup() { step('validate'); if (failure && failure !== 'recover') throw new Error('Invalid copied configuration') },
    async activateAfterMigrationValidation() { step('activate'); expect(calls).toContain('complete') },
    async stopAllAndWait() { step('stop'); if (failure === 'shutdown') throw new Error('Runtime process did not exit') },
  }
  const context = {
    app: { whenReady: () => Promise.resolve(), on: vi.fn(), getPath: (name: string) => `fixture-${name}` },
    process: { env, platform: 'win32' },
    applyWindowsAppUserModelId: () => {}, applySystemPrefs: () => {}, clearAppManagedPortableEnv: () => step('clearEnv'),
    applyBundledStarCodeEnv: () => {}, applyStarAgentExecutableEnv: () => {}, applyHostArchEnv: () => 'x64',
    advertiseToStarCode: () => step('advertise'),
    applyStartupPortableMode: () => step('applyRoot'), getDataMigration: () => migration,
    setStorageWritesFrozen: vi.fn(), dialog: { showErrorBox: vi.fn() },
    createMainWindow: async () => step('window'), installSystemAppearanceWatch: () => {},
    screen: { on: vi.fn() }, mainWindow: null, workspaceBrowserService: null,
    getServerRuntime: () => runtime, serverRuntime: runtime as typeof runtime | null,
    getPublicAccessManager: () => ({ restore: async () => step('publicAccess') }),
    installApplicationMenu: async () => {}, shouldInstallTray: () => false,
    scheduleNotificationSmoke: () => {}, Notification: {}, emitNotificationAction: () => {},
    // The console's product name follows brand.json (brandName.ts); this fixture reads no file.
    watchBrandName: () => ({ current: () => 'STAR', refresh: () => {}, dispose: () => {} }),
    brandNameFile: () => '', applyBrandName: () => {},
    brandAgentName: (name: string) => `${name} Agent`, currentBrandName: () => 'STAR',
    console: { error: vi.fn() },
    // 应用目录 cc-haha → star-agent 与内置浏览器分区的改名（appDataMigration.ts），这里只记顺序。
    claudeConfigDir: () => 'fixture-config',
    migrateBrowserPartitionAtStartup: () => step('renameBrowserPartition'),
    migrateAppDataFoldersAtStartup: () => step('renameAppFolder'),
  }
  await runInNewContext(source.slice(start, end), context)
  return { calls, context, env }
}

describe('migration startup admission boundary', () => {
  it('persists validation before admitting tasks or restoring public access', async () => {
    const f = await startupFixture()
    // STAR Code's discovery file is written once the window exists, on the final data root.
    // A start that validates a moved data directory leaves the app-folder rename to the next start.
    expect(f.calls).toEqual(['renameBrowserPartition', 'clearEnv', 'recover', 'applyRoot', 'start', 'validate', 'complete', 'activate', 'publicAccess', 'window', 'advertise'])
    expect(f.env.CC_HAHA_MIGRATION_VALIDATION).toBeUndefined()
    expect(f.context.setStorageWritesFrozen).not.toHaveBeenCalled()
  })

  it('stops the validating runtime before rolling back and restarting the old root', async () => {
    const f = await startupFixture('validate')
    expect(f.calls).toEqual(['renameBrowserPartition', 'clearEnv', 'recover', 'applyRoot', 'start', 'validate', 'stop', 'rollback', 'clearEnv', 'applyRoot', 'start', 'publicAccess', 'window', 'advertise'])
    expect(f.calls).not.toContain('activate')
    expect(f.env.CC_HAHA_MIGRATION_VALIDATION).toBeUndefined()
  })

  // 普通启动：数据根目录定下来之后、本地服务启动之前，把老版本的 cc-haha 应用目录改名。
  it('renames the app folder on the settled data root before the local server starts', async () => {
    const f = await startupFixture(undefined, 'none')
    expect(f.calls).toEqual(['renameBrowserPartition', 'clearEnv', 'recover', 'applyRoot', 'renameAppFolder', 'start', 'publicAccess', 'window', 'advertise'])
    expect(f.env.CC_HAHA_MIGRATION_VALIDATION).toBeUndefined()
  })

  it.each(['recover', 'rollback', 'shutdown'] as const)('fails closed when %s cannot complete safely', async failure => {
    const f = await startupFixture(failure)
    expect(f.context.setStorageWritesFrozen).toHaveBeenCalledWith(true)
    expect(f.context.dialog.showErrorBox).toHaveBeenCalledOnce()
    expect(f.calls.filter(call => call === 'start')).toHaveLength(failure === 'recover' ? 0 : 1)
    expect(f.calls).not.toContain('activate')
    expect(f.calls).not.toContain('publicAccess')
    expect(f.calls.at(-1)).toBe('window')
  })
})
