import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, posix, win32 } from 'node:path'
import { appDataDirName, LEGACY_APP_DATA_DIR_NAME, resolveAppDataDir } from './appDataDir.js'

export type StorageRelocations = {
  version: 1
  previousRoots: string[]
  [key: string]: unknown
}

export const MANAGED_ATTACHMENT_PREFIXES = [
  'uploads',
  'image-cache',
  'im-downloads',
  'cc-haha/generated-images',
  'star-agent/generated-images',
] as const

export function activeStorageRoot(): string {
  return process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
}

export function readStorageRelocations(configDir = activeStorageRoot()): StorageRelocations {
  let value: unknown
  try {
    value = JSON.parse(readFileSync(join(resolveAppDataDir(configDir), 'storage-relocations.json'), 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { version: 1, previousRoots: [] }
    throw new Error('Cannot read storage relocation metadata', { cause: error })
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid storage relocation metadata')
  }
  const record = value as Record<string, unknown>
  if (record.version !== 1 || !Array.isArray(record.previousRoots) ||
    !record.previousRoots.every(root => typeof root === 'string' && root.length > 0 &&
      !root.includes('\0') && (process.platform === 'win32' ? win32 : posix).isAbsolute(root))) {
    throw new Error('Unsupported or invalid storage relocation metadata')
  }
  return record as StorageRelocations
}

/**
 * Moves a path from the app folder's old name (`cc-haha/…`) to the one now in
 * use when that folder has been renamed (appDataDir.ts); anything else, and
 * every path while the old folder is still in use, stays as it is.
 */
function retargetAppDataPath(relativePath: string, appDataName: string | undefined, platform: string): string {
  if (!appDataName || appDataName === LEGACY_APP_DATA_DIR_NAME) return relativePath
  const comparable = relativePath.replaceAll('\\', '/')
  const head = comparable.split('/', 1)[0]!
  const isLegacy = platform === 'win32' ? head.toLowerCase() === LEGACY_APP_DATA_DIR_NAME : head === LEGACY_APP_DATA_DIR_NAME
  return isLegacy ? `${appDataName}${relativePath.slice(head.length)}` : relativePath
}

/**
 * Resolve only app-owned attachment locations. Project files and transcript text stay unchanged.
 *
 * `appDataName` is the app folder's current name under `configDir`. Given one
 * other than the old `cc-haha`, a path under `<configDir>/cc-haha/` — a STAR
 * output, a generated image an older transcript still names — resolves into
 * the renamed folder, and so does a managed `cc-haha/generated-images` path
 * under a previous root.
 */
export function mapRelocatedAttachmentPath(
  inputPath: string,
  configDir: string,
  previousRoots: readonly string[],
  platform: string = process.platform,
  appDataName?: string,
): string {
  const paths = platform === 'win32' ? win32 : posix
  if (!paths.isAbsolute(inputPath) || inputPath.includes('\0')) return inputPath
  const normalized = paths.normalize(inputPath).normalize('NFC')
  const inside = (root: string): string | null => {
    const relativePath = paths.relative(paths.normalize(root).normalize('NFC'), normalized)
    if (!relativePath || relativePath === '..' || relativePath.startsWith(`..${paths.sep}`) || paths.isAbsolute(relativePath)) return null
    return relativePath
  }
  const current = inside(configDir)
  if (current !== null) {
    const retargeted = retargetAppDataPath(current, appDataName, platform)
    if (retargeted !== current) return paths.join(configDir, retargeted).normalize('NFC')
  }
  for (const root of previousRoots) {
    const relativePath = inside(root)
    if (relativePath === null) continue
    const comparable = relativePath.replaceAll('\\', '/')
    const matchingPath = platform === 'win32' ? comparable.toLowerCase() : comparable
    if (MANAGED_ATTACHMENT_PREFIXES.some(prefix => matchingPath.startsWith(`${prefix}/`))) {
      return paths.join(configDir, retargetAppDataPath(relativePath, appDataName, platform)).normalize('NFC')
    }
  }
  return inputPath
}

export function resolveRelocatedAttachmentPath(inputPath: string, configDir = activeStorageRoot()): string {
  return mapRelocatedAttachmentPath(inputPath, configDir, readStorageRelocations(configDir).previousRoots, process.platform, appDataDirName(configDir))
}
