import { existsSync, readdirSync, renameSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The app's own folder inside the Claude config directory:
 * `<CLAUDE_CONFIG_DIR or ~/.claude>/star-agent` — providers, managed settings,
 * the STAR session, the local index databases, traces, diagnostics and the
 * other files only this app reads.
 *
 * Builds before 2026-12 named it `cc-haha`, after the open-source project this
 * app grew from (「全局不允许出现 cc-haha 的标识」). The desktop host renames that
 * folder once, at startup, before the local server and any CLI child exist
 * (`migrateLegacyAppDataDir`). Until that has happened — first start of a new
 * build, or a rename the OS refused because something still had a file open —
 * every reader resolves to the old folder, so no process writes one folder
 * while another reads the other.
 */
export const APP_DATA_DIR_NAME = 'star-agent'

/** What older builds called the folder. Only the resolver and the migration look for it. */
export const LEGACY_APP_DATA_DIR_NAME = 'cc-haha'

/** The folder name to use under `configDir`: the new one, or the old one while it is still in place. */
export function appDataDirName(configDir: string): string {
  if (existsSync(join(configDir, APP_DATA_DIR_NAME))) return APP_DATA_DIR_NAME
  if (existsSync(join(configDir, LEGACY_APP_DATA_DIR_NAME))) return LEGACY_APP_DATA_DIR_NAME
  return APP_DATA_DIR_NAME
}

/** `<configDir>/star-agent`, or `<configDir>/cc-haha` while an older install has not been renamed yet. */
export function resolveAppDataDir(configDir: string): string {
  return join(configDir, appDataDirName(configDir))
}

export type AppDataDirMigration =
  /** Nothing to do: no old folder. */
  | { status: 'none' }
  /** The old folder was renamed as a whole. */
  | { status: 'renamed' }
  /** Both folders existed: what the new one lacked was moved over; `kept` stayed in the old one. */
  | { status: 'merged'; moved: string[]; kept: string[] }
  /** The OS refused (a file inside is in use): the old folder stays in use until the next start. */
  | { status: 'deferred'; reason: string }

function errorText(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | null)?.code
  const message = error instanceof Error ? error.message : String(error)
  return code ? `${code}: ${message}` : message
}

/**
 * Renames `<configDir>/cc-haha` to `<configDir>/star-agent`.
 *
 * Call it only where nothing else can have the folder open — the desktop
 * host's primary instance, before it starts the local server. A rename is one
 * atomic step on the same volume: nothing is copied and nothing is deleted, so
 * a failure leaves the old folder exactly as it was.
 */
export function migrateLegacyAppDataDir(configDir: string): AppDataDirMigration {
  return migrateLegacyFolder(join(configDir, LEGACY_APP_DATA_DIR_NAME), join(configDir, APP_DATA_DIR_NAME))
}

/**
 * Moves `legacy` to `current`: a rename when only the old one exists; when both
 * do (an older build ran again after the move and made a fresh folder), each
 * entry the new folder lacks is moved over and anything present in both stays
 * where it is — nothing is overwritten or deleted.
 */
export function migrateLegacyFolder(legacy: string, current: string): AppDataDirMigration {
  if (!existsSync(legacy)) return { status: 'none' }
  if (!existsSync(current)) {
    try {
      renameSync(legacy, current)
      return { status: 'renamed' }
    } catch (error) {
      return { status: 'deferred', reason: errorText(error) }
    }
  }
  const moved: string[] = []
  const kept: string[] = []
  let entries: string[]
  try {
    entries = readdirSync(legacy)
  } catch (error) {
    return { status: 'deferred', reason: errorText(error) }
  }
  for (const entry of entries) {
    const target = join(current, entry)
    if (existsSync(target)) {
      kept.push(entry)
      continue
    }
    try {
      renameSync(join(legacy, entry), target)
      moved.push(entry)
    } catch {
      kept.push(entry)
    }
  }
  if (kept.length === 0) {
    try {
      rmdirSync(legacy)
    } catch {
      // Something appeared in the meantime; leave the (now unused) folder alone.
    }
  }
  return { status: 'merged', moved, kept }
}
