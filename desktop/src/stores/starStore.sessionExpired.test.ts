import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
  quota: vi.fn(),
  status: vi.fn(),
}))

vi.mock('../api/star', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/star')>()
  return { ...actual, starApi: { ...actual.starApi, quota: apiMocks.quota, status: apiMocks.status } }
})

import { useStarStore } from './starStore'

const signedInStatus = {
  configured: true,
  baseUrl: 'https://star.example',
  signedIn: true,
  user: { id: 'u1', email: null, phone: null, nickname: 'tester', avatar: null, inviteCode: null },
} as unknown as NonNullable<ReturnType<typeof useStarStore.getState>['status']>

describe('starStore · expired service session', () => {
  beforeEach(() => {
    apiMocks.quota.mockReset()
    apiMocks.status.mockReset()
    apiMocks.status.mockResolvedValue(signedInStatus)
    useStarStore.setState({ status: signedInStatus, quota: null, sessionExpired: false })
  })

  it('flags the session as expired when the service rejects the token, instead of leaving plan and credits blank', async () => {
    // The local session file still says signed in; only the service knows the token is dead.
    apiMocks.quota.mockRejectedValue(Object.assign(new Error('请先登录'), { status: 401 }))

    await useStarStore.getState().refreshQuota()

    expect(useStarStore.getState().sessionExpired).toBe(true)
    expect(useStarStore.getState().quota).toBeNull()
  })

  it('clears the flag once a quota loads again', async () => {
    useStarStore.setState({ sessionExpired: true })
    apiMocks.quota.mockResolvedValue({ planName: '专业版', planTier: 'paid', credits: 120, expiresAt: null })

    await useStarStore.getState().refreshQuota()

    expect(useStarStore.getState().sessionExpired).toBe(false)
    expect(useStarStore.getState().quota?.planName).toBe('专业版')
  })

  it('does not call a network hiccup an expired login', async () => {
    apiMocks.quota.mockRejectedValue(Object.assign(new Error('STAR 服务不可达'), { status: 502 }))

    await useStarStore.getState().refreshQuota()

    expect(useStarStore.getState().sessionExpired).toBe(false)
  })
})
