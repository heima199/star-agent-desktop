import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { desktopCheckinView, getStarQuota } from '../services/star/starAccountService.js'
import { normalizeStarUser, writeStarSession } from '../services/star/starSession.js'

// 「虽然显示签到过了，但是缺少状态展示」: the desktop claims at POST /desktop/checkin
// (checkin_logs, streak rewards) but read its state from /subscription/quota,
// whose `checkin` is the web site's separate daily check-in (credit_logs, where
// `times` is bonus chats, not a streak). After a desktop claim the panel still
// said 今天还没签到 / 已连签 0 天 and a second click answered 今天已经签到过了.
describe('desktopCheckinView', () => {
  it('maps the desktop check-in status onto checked / streak / next reward', () => {
    expect(desktopCheckinView({ enabled: true, claimedToday: true, streak: 5, nextTokens: 30, lastCheckinAt: 1, streakBonusMaxDays: 7, balance: 100 }))
      .toEqual({ checked: true, times: 5, credits: 30, enabled: true })
    expect(desktopCheckinView({ enabled: false, claimedToday: false, streak: 0, nextTokens: '10' }))
      .toEqual({ checked: false, times: 0, credits: 10, enabled: false })
  })

  it('is nothing for an answer that is not a desktop check-in status', () => {
    for (const raw of [null, undefined, 'ok', 42, {}, { checked: true, times: 3, credits: 4 }, { claimedToday: 'yes' }]) {
      expect(desktopCheckinView(raw)).toBeUndefined()
    }
  })
})

describe('getStarQuota check-in', () => {
  const saved = { config: process.env.CLAUDE_CONFIG_DIR, base: process.env.CC_HAHA_STAR_BASE_URL, secret: process.env.CC_HAHA_STAR_APP_SECRET }
  const restore = (name: string, value: string | undefined) => { if (value === undefined) delete process.env[name]; else process.env[name] = value }
  let service: ReturnType<typeof Bun.serve>
  let configDir = ''
  let requests: string[] = []
  let desktopCheckin: () => Response = () => Response.json({})

  beforeAll(() => {
    service = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch(request) {
        const url = new URL(request.url)
        requests.push(`${request.method} ${url.pathname} ${request.headers.get('authorization') ?? ''}`)
        if (url.pathname === '/api/subscription/quota') {
          return Response.json({
            plan: { name: 'Ultra' },
            credits: { remaining: 88 },
            normalModel: { quota: 100, used: 27 },
            // The web site's check-in: not done there today, 3 bonus chats on its last one.
            checkin: { checked: false, times: 3, credits: 4 },
          })
        }
        if (url.pathname === '/api/desktop/checkin') return desktopCheckin()
        return new Response('not found', { status: 404 })
      },
    })
    configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'star-checkin-'))
    process.env.CLAUDE_CONFIG_DIR = configDir
    process.env.CC_HAHA_STAR_BASE_URL = `http://127.0.0.1:${service.port}`
    process.env.CC_HAHA_STAR_APP_SECRET = 'test-secret'
    writeStarSession({ token: 'test-token', user: normalizeStarUser({ id: 'u1' }), signedInAt: 0 })
  })

  afterAll(() => {
    service.stop(true)
    fs.rmSync(configDir, { recursive: true, force: true })
    restore('CLAUDE_CONFIG_DIR', saved.config)
    restore('CC_HAHA_STAR_BASE_URL', saved.base)
    restore('CC_HAHA_STAR_APP_SECRET', saved.secret)
  })

  beforeEach(() => {
    requests = []
  })

  it('reads the state from the same desktop check-in the claim goes to', async () => {
    desktopCheckin = () => Response.json({ enabled: true, claimedToday: true, streak: 5, nextTokens: 30, lastCheckinAt: 1, streakBonusMaxDays: 7, balance: 88 })
    const quota = await getStarQuota()

    expect(quota.checkin).toEqual({ checked: true, times: 5, credits: 30, enabled: true })
    expect(quota.planName).toBe('Ultra')
    expect(quota.normal).toEqual({ quota: 100, used: 27 })
    expect(requests).toContain('GET /api/desktop/checkin Bearer test-token')
  })

  it('keeps the rest of the quota and leaves the check-in out when its status cannot load', async () => {
    desktopCheckin = () => new Response('boom', { status: 500 })
    const quota = await getStarQuota()

    expect(quota.checkin).toBeUndefined()
    expect(quota.credits).toBe(88)
  })
})
