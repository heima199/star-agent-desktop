import path from 'node:path'

import {
  migrateLegacyAppDataDir,
  migrateLegacyFolder,
  type AppDataDirMigration,
} from '../../../src/utils/appDataDir'
import {
  LEGACY_WORKSPACE_BROWSER_PARTITION_DIR,
  WORKSPACE_BROWSER_PARTITION,
} from '../../src/lib/workspace/browserGuestContract'

/**
 * Startup renames of the folders older builds named after the upstream
 * project (「配置目录 cc-haha 改名并迁移数据」):
 *
 * - `<config>/cc-haha` → `<config>/star-agent`, the app folder the local
 *   server, the CLI and this host all read (src/utils/appDataDir.ts);
 * - `<userData>/cc-haha` → `<userData>/star-agent`, where public access keeps
 *   its state when no data directory was chosen;
 * - `<userData>/Partitions/cc-haha-browser-app` → `…/star-agent-browser-app`,
 *   the built-in browser's cookies and cache, so its logins survive.
 *
 * Run by the primary instance only, before the local server starts and before
 * any session uses the partition: nothing else has these folders open, and a
 * rename the OS refuses anyway (a file still in use) leaves the old folder in
 * use until the next start.
 */

/** Chromium keeps a `persist:<name>` session under `<userData>/Partitions/<name>`. */
export function partitionDirName(partition: string): string {
  return partition.replace(/^persist:/, '')
}

export function migrateWorkspaceBrowserPartition(userDataDir: string): AppDataDirMigration {
  const partitions = path.join(userDataDir, 'Partitions')
  return migrateLegacyFolder(
    path.join(partitions, LEGACY_WORKSPACE_BROWSER_PARTITION_DIR),
    path.join(partitions, partitionDirName(WORKSPACE_BROWSER_PARTITION)),
  )
}

export type FolderMigrationLog = (message: string) => void

function report(label: string, result: AppDataDirMigration, log: FolderMigrationLog): AppDataDirMigration {
  if (result.status === 'renamed') log(`[desktop] ${label}: renamed to the new name`)
  else if (result.status === 'merged') log(`[desktop] ${label}: merged (${result.moved.length} moved, ${result.kept.length} kept in the old folder)`)
  else if (result.status === 'deferred') log(`[desktop] ${label}: still in use, kept for now (${result.reason})`)
  return result
}

/** Must run before `session.fromPartition` is called for the workspace browser. */
export function migrateBrowserPartitionAtStartup(userDataDir: string, log: FolderMigrationLog = console.info): AppDataDirMigration {
  return report('workspace browser partition', migrateWorkspaceBrowserPartition(userDataDir), log)
}

/** Must run after the data directory is settled (portable mode) and before the local server starts. */
export function migrateAppDataFoldersAtStartup(
  options: { configDir: string; userDataDir: string },
  log: FolderMigrationLog = console.info,
): { config: AppDataDirMigration; userData: AppDataDirMigration } {
  const config = report('app data folder', migrateLegacyAppDataDir(options.configDir), log)
  const userData = path.resolve(options.userDataDir) === path.resolve(options.configDir)
    ? config
    : report('host app data folder', migrateLegacyAppDataDir(options.userDataDir), log)
  return { config, userData }
}
