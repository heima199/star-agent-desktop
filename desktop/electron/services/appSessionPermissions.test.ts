import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { WebContents } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { installAppSessionPermissions } from './appSessionPermissions'

type CheckHandler = (
  contents: WebContents | null,
  permission: string,
  origin: string,
  details: Record<string, unknown>,
) => boolean
type RequestHandler = (
  contents: WebContents,
  permission: string,
  callback: (granted: boolean) => void,
  details: Record<string, unknown>,
) => void

const APP_URL = 'file:///Applications/STAR.app/Contents/Resources/app.asar/dist/index.html'

function setup() {
  const appWindow = { id: 1 } as unknown as WebContents
  let check!: CheckHandler
  let request!: RequestHandler
  const session = {
    setPermissionCheckHandler: vi.fn((handler: CheckHandler) => { check = handler }),
    setPermissionRequestHandler: vi.fn((handler: RequestHandler) => { request = handler }),
  }
  installAppSessionPermissions(session as never)
  const ask = (permission: string, details: Record<string, unknown> = {}) => new Promise<boolean>(resolve => {
    request(appWindow, permission, resolve, { isMainFrame: true, requestingUrl: APP_URL, ...details })
  })
  const probe = (permission: string, details: Record<string, unknown> = {}) =>
    check(appWindow, permission, 'file:///', { isMainFrame: true, requestingUrl: APP_URL, ...details })
  return { session, ask, probe }
}

describe('installAppSessionPermissions', () => {
  it('installs both handlers on the session it is given', () => {
    const { session } = setup()
    expect(session.setPermissionCheckHandler).toHaveBeenCalledTimes(1)
    expect(session.setPermissionRequestHandler).toHaveBeenCalledTimes(1)
  })

  // 语音输入在时，这正是被放行的请求：应用自己的主窗口主框架、只要音频。
  // 移除后它和任何别的采集请求一样被拒绝。
  it.each([
    [['audio']],
    [['video']],
    [['audio', 'video']],
  ])('denies media capture requests from the app window itself (%j)', async (mediaTypes) => {
    const { ask } = setup()
    await expect(ask('media', { mediaTypes })).resolves.toBe(false)
  })

  it('denies media capture from embedded frames as well', async () => {
    const { ask, probe } = setup()
    await expect(ask('media', { isMainFrame: false, requestingUrl: 'http://127.0.0.1:5173/', mediaTypes: ['audio'] })).resolves.toBe(false)
    expect(probe('media', { isMainFrame: false, requestingUrl: 'http://127.0.0.1:5173/', mediaType: 'audio' })).toBe(false)
  })

  it.each(['audio', 'video'])('reports %s capture as not permitted to permission checks', (mediaType) => {
    const { probe } = setup()
    expect(probe('media', { mediaType })).toBe(false)
  })

  // 装上处理器就替换了 Electron 的默认放行；其余权限必须保持原来的行为。
  it.each(['notifications', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen', 'openExternal'])(
    'keeps the previous behaviour for %s',
    async (permission) => {
      const { ask, probe } = setup()
      await expect(ask(permission)).resolves.toBe(true)
      expect(probe(permission)).toBe(true)
    },
  )
})

describe('app session permission wiring', () => {
  const desktopRoot = existsSync(path.resolve(process.cwd(), 'electron', 'main.ts'))
    ? process.cwd()
    : path.resolve(process.cwd(), 'desktop')
  const mainSource = readFileSync(path.join(desktopRoot, 'electron', 'main.ts'), 'utf8')
  const mainWindowSource = mainSource.slice(
    mainSource.indexOf('async function createMainWindow()'),
    mainSource.indexOf('if (!acquireSingleInstanceLock'),
  )

  it('installs the policy once, on the session the app windows share', () => {
    expect(mainWindowSource).toContain('installAppSessionPermissions(mainWindow.webContents.session)')
    expect(mainSource.match(/installAppSessionPermissions\(/g)).toHaveLength(1)
  })

  it('no longer asks macOS for microphone access anywhere in the host', () => {
    expect(mainSource).not.toContain('installMicrophonePermissions')
    expect(mainSource).not.toContain('askForMediaAccess')
    expect(mainSource).not.toMatch(/\bsystemPreferences\b/)
  })

  // 语音输入是唯一用麦克风的功能：打包配置里不再声明麦克风用途，也不再申请录音权限。
  it('ships no microphone entitlement or usage description', () => {
    for (const file of ['entitlements.mac.plist', 'entitlements.mac.inherit.plist']) {
      const plist = readFileSync(path.join(desktopRoot, 'build', file), 'utf8')
      expect(plist).not.toContain('com.apple.security.device.audio-input')
    }
    const pkg = JSON.parse(readFileSync(path.join(desktopRoot, 'package.json'), 'utf8'))
    expect(pkg.build.mac.extendInfo?.NSMicrophoneUsageDescription).toBeUndefined()
    // 打包仍然走同一套 hardened runtime 签名配置。
    expect(pkg.build.mac.entitlements).toBe('build/entitlements.mac.plist')
    expect(pkg.build.mac.entitlementsInherit).toBe('build/entitlements.mac.inherit.plist')
  })
})
