import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import '@testing-library/jest-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { starApi, type StarQuota, type StarStatus } from '@/api/star'
import { ApiError } from '@/api/client'
import { clearStarCreditsAutoConfirm, confirmStarQuotaBeforeSend, useStarStore } from '@/stores/starStore'
import { useTabStore } from '@/stores/tabStore'
import { useUIStore } from '@/stores/uiStore'
import { StarDialogs, checkinWeekDone } from './StarDialogs'

const initialStarState = useStarStore.getState()
const initialUIState = useUIStore.getState()
const initialTabState = useTabStore.getState()
const originalClipboard = navigator.clipboard

const plan = (id: string, name: string, monthlyPrice: number) => ({
  id, name, monthlyPrice, enabled: true, audience: 'personal', normalModelQuota: 100, features: { tags: [] },
})

const quotaWith = (checkin: StarQuota['checkin']) =>
  ({ planName: '免费版', planTier: 'free', credits: 10, expiresAt: null, checkin }) as StarQuota

const SIGNED_IN = { configured: true, baseUrl: '', signedIn: true, user: { id: 'u1', nickname: '测试', avatar: null, inviteCode: 'FROMSTATUS' } } as unknown as StarStatus

function stubClipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  return writeText
}

beforeEach(() => {
  useUIStore.setState({ toasts: [] })
})

afterEach(() => {
  cleanup()
  clearStarCreditsAutoConfirm()
  useStarStore.setState(initialStarState)
  useUIStore.setState(initialUIState)
  useTabStore.setState(initialTabState)
  Object.defineProperty(navigator, 'clipboard', { value: originalClipboard, configurable: true })
  vi.restoreAllMocks()
})

// 会员套餐铺成一排：四个套餐并列对比，第四个不再掉到第二行。
it('lays every purchasable plan out in one row', async () => {
  vi.spyOn(starApi, 'plans').mockResolvedValue({
    plans: [plan('go', 'Go', 68), plan('pro', 'Pro', 98), plan('max', 'Max', 188), plan('ultra', 'Ultra', 358)],
    creditPacks: [],
    paymentMethods: {},
  } as never)
  useStarStore.setState({ upgradeOpen: 'plan' } as never)
  render(<StarDialogs />)

  const grid = await screen.findByTestId('star-plan-grid')
  expect(await screen.findByText('Ultra')).toBeInTheDocument()
  expect(grid.style.getPropertyValue('--plan-cols')).toBe('4')
  expect(grid).toHaveClass('md:grid-cols-[repeat(var(--plan-cols),minmax(0,1fr))]')
})

// 套餐卡只写「高级模型 X 次/天」一行：线上每个套餐的普通、高级次数相同，我们也只有这一种模型额度。
it('names one daily allowance on a plan card: 高级模型', async () => {
  vi.spyOn(starApi, 'plans').mockResolvedValue({
    plans: [
      { ...plan('go', 'Go', 68), normalModelQuota: 100, premiumModelQuota: 100 },
      { ...plan('old', 'Old', 98), normalModelQuota: 50 },
    ],
    creditPacks: [],
    paymentMethods: {},
  } as never)
  useStarStore.setState({ upgradeOpen: 'plan' } as never)
  render(<StarDialogs />)

  const grid = await screen.findByTestId('star-plan-grid')
  await within(grid).findByText('Go')
  expect(within(grid).queryByText(/普通模型/)).not.toBeInTheDocument()
  expect(within(grid).getByText('· 高级模型 100 次/天')).toBeInTheDocument()
  // 老套餐只填了普通次数：照样写成高级模型这一行。
  expect(within(grid).getByText('· 高级模型 50 次/天')).toBeInTheDocument()
})

describe('checkinWeekDone', () => {
  it.each([
    [0, false, 0],
    [2, false, 2],
    [3, true, 3],
    [7, true, 7],
    [7, false, 0],
    [8, true, 1],
    [14, true, 7],
  ])('streak %i, checked today %s → %i cells of the week done', (streak, checked, done) => {
    expect(checkinWeekDone(streak, checked)).toBe(done)
  })
})

// 签到从「点菜单直接签」改成独立面板：先看连签与本周进度，再在面板里领取。
describe('check-in panel', () => {
  it('shows the streak and the week, and claims from its own button', async () => {
    const refreshQuota = vi.fn(async () => {})
    const checkin = vi.spyOn(starApi, 'checkin').mockResolvedValue({ tokens: 30 })
    useStarStore.setState({ status: SIGNED_IN, quota: quotaWith({ checked: false, times: 2, credits: 30 }), refreshQuota, checkinOpen: true } as never)
    render(<StarDialogs />)

    const dialog = screen.getByTestId('star-checkin-dialog')
    expect(within(dialog).getByTestId('star-checkin-streak')).toHaveTextContent('已连签 2 天')
    expect(dialog).toHaveTextContent('今天签到可领 30 积分')
    const days = within(dialog).getAllByTestId('star-checkin-day')
    expect(days).toHaveLength(7)
    expect(days.filter(day => day.hasAttribute('data-done'))).toHaveLength(2)
    expect(days[2]).toHaveAttribute('data-today', 'true')

    fireEvent.click(within(dialog).getByRole('button', { name: '立即签到' }))
    await waitFor(() => expect(useUIStore.getState().toasts).toEqual([
      expect.objectContaining({ type: 'success', message: '签到成功，30 积分已到账' }),
    ]))
    expect(checkin).toHaveBeenCalledOnce()
    // 打开时读一次、签完再读一次，菜单与横幅随之变成「今日已签到」。
    expect(refreshQuota).toHaveBeenCalledTimes(2)
  })

  it('cannot claim twice in a day and says when the next reward comes', () => {
    const checkin = vi.spyOn(starApi, 'checkin')
    useStarStore.setState({ status: SIGNED_IN, quota: quotaWith({ checked: true, times: 3, credits: 40 }), refreshQuota: async () => {}, checkinOpen: true } as never)
    render(<StarDialogs />)

    const dialog = screen.getByTestId('star-checkin-dialog')
    expect(dialog).toHaveTextContent('今日已签到，明天签到可领 40 积分')
    expect(within(dialog).getAllByTestId('star-checkin-day').filter(day => day.hasAttribute('data-done'))).toHaveLength(3)
    expect(within(dialog).getAllByTestId('star-checkin-day').some(day => day.hasAttribute('data-today'))).toBe(false)
    expect(within(dialog).getByRole('button', { name: '今日已签到' })).toBeDisabled()
    expect(checkin).not.toHaveBeenCalled()
  })

  it('closes through the store', () => {
    useStarStore.setState({ status: SIGNED_IN, quota: quotaWith({ checked: false, times: 0, credits: 10 }), refreshQuota: async () => {}, checkinOpen: true } as never)
    render(<StarDialogs />)

    act(() => useStarStore.getState().closeCheckin())
    expect(screen.queryByTestId('star-checkin-dialog')).not.toBeInTheDocument()
  })

  // 「虽然显示签到过了，但是缺少状态展示」：领完或被告知今天领过，面板当场切到已签到，
  // 不等额度刷新（刷新回来的状态以前读的是网页版另一套签到，一直是「未签到」）。
  it('switches to the checked-in state straight from the claim result', async () => {
    vi.spyOn(starApi, 'checkin').mockResolvedValue({ ok: true, tokens: 30, streak: 3, nextTokens: 40, balance: 100, streakBonusMaxDays: 7 })
    useStarStore.setState({ status: SIGNED_IN, quota: quotaWith({ checked: false, times: 2, credits: 30, enabled: true }), refreshQuota: async () => {}, checkinOpen: true } as never)
    render(<StarDialogs />)

    const dialog = screen.getByTestId('star-checkin-dialog')
    expect(within(dialog).getByTestId('star-checkin-state')).toHaveTextContent('今日未签到')
    fireEvent.click(within(dialog).getByRole('button', { name: '立即签到' }))

    expect(await within(dialog).findByRole('button', { name: '今日已签到' })).toBeDisabled()
    expect(within(dialog).getByTestId('star-checkin-state')).toHaveTextContent('今日已签到')
    expect(within(dialog).getByTestId('star-checkin-streak')).toHaveTextContent('已连签 3 天')
    expect(dialog).toHaveTextContent('今日已签到，明天签到可领 40 积分')
    expect(within(dialog).getAllByTestId('star-checkin-day').filter(day => day.hasAttribute('data-done'))).toHaveLength(3)
  })

  it('shows today as checked in when the claim answers 今天已经签到过了', async () => {
    vi.spyOn(starApi, 'checkin').mockRejectedValue(new ApiError(409, { error: 'STAR_UPSTREAM', message: '今天已经签到过了' }))
    useStarStore.setState({ status: SIGNED_IN, quota: quotaWith({ checked: false, times: 0, credits: 10 }), refreshQuota: async () => {}, checkinOpen: true } as never)
    render(<StarDialogs />)

    const dialog = screen.getByTestId('star-checkin-dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: '立即签到' }))

    expect(await within(dialog).findByRole('button', { name: '今日已签到' })).toBeDisabled()
    expect(within(dialog).getByTestId('star-checkin-state')).toHaveTextContent('今日已签到')
    expect(useUIStore.getState().toasts).toEqual([expect.objectContaining({ type: 'info', message: '今天已经签到过了' })])
  })

  it('says check-in is off instead of offering a claim the service will refuse', () => {
    useStarStore.setState({ status: SIGNED_IN, quota: quotaWith({ checked: false, times: 0, credits: 0, enabled: false }), refreshQuota: async () => {}, checkinOpen: true } as never)
    render(<StarDialogs />)

    const dialog = screen.getByTestId('star-checkin-dialog')
    expect(dialog).toHaveTextContent('签到功能暂未开启')
    expect(within(dialog).getByRole('button', { name: '立即签到' })).toBeDisabled()
    expect(within(dialog).queryByTestId('star-checkin-state')).not.toBeInTheDocument()
    expect(within(dialog).getAllByTestId('star-checkin-day').some(day => day.hasAttribute('data-today'))).toBe(false)
  })

  it('still lets the claim through when the status cannot be read', async () => {
    useStarStore.setState({ status: SIGNED_IN, quota: { planName: '免费版', planTier: 'free', credits: 10, expiresAt: null }, refreshQuota: async () => {}, checkinOpen: true } as never)
    render(<StarDialogs />)

    const dialog = screen.getByTestId('star-checkin-dialog')
    expect(await within(dialog).findByText('签到状态暂时读不到，可以直接签到')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '立即签到' })).toBeEnabled()
  })
})

// 邀约不再只把文案塞进剪贴板：链接和邀请码都摆在面板上，看得见，也能一键复制。
describe('invite panel', () => {
  const INVITE = { inviteCode: 'AB12', rewardCredits: 50, maxRewards: 10, invitedCount: 3, inviteRewardCount: 2 }

  it('shows the invite link and code in sight and copies the link', async () => {
    const writeText = stubClipboard()
    vi.spyOn(starApi, 'distribution').mockResolvedValue({ invite: INVITE } as never)
    useStarStore.setState({ status: SIGNED_IN, inviteOpen: true } as never)
    render(<StarDialogs />)

    const link = await screen.findByTestId('star-invite-link')
    expect(link).toHaveValue('https://bo.spkx.cn/spkx-auth/invite/AB12')
    expect(link).toHaveAttribute('readonly')
    expect(screen.getByRole('textbox', { name: '邀请链接' })).toBe(link)
    expect(screen.getByTestId('star-invite-code')).toHaveTextContent('AB12')
    const dialog = screen.getByTestId('star-invite-dialog')
    expect(dialog).toHaveTextContent('你可获得 50 积分（最多奖励 10 次）')
    expect(dialog).toHaveTextContent('已邀请 3 人 · 已获奖励 2 次')

    fireEvent.click(screen.getByRole('button', { name: '复制链接' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('https://bo.spkx.cn/spkx-auth/invite/AB12'))
    expect(await screen.findByRole('button', { name: '已复制' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '复制邀请文案' }))
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(expect.stringContaining('https://bo.spkx.cn/spkx-auth/invite/AB12')))
  })

  // 运营在后台关掉邀请奖励时（/growth/invite 的 enabled=false），链接照样给，但不再许诺积分。
  it('keeps the link but promises no credits while invite rewards are switched off', async () => {
    const writeText = stubClipboard()
    vi.spyOn(starApi, 'distribution').mockResolvedValue({ invite: { ...INVITE, enabled: false } } as never)
    useStarStore.setState({ status: SIGNED_IN, inviteOpen: true } as never)
    render(<StarDialogs />)

    expect(await screen.findByTestId('star-invite-link')).toHaveValue('https://bo.spkx.cn/spkx-auth/invite/AB12')
    const rule = screen.getByTestId('star-invite-rule')
    expect(rule).toHaveTextContent('邀请奖励暂未开启')
    expect(rule).not.toHaveTextContent('你可获得')

    fireEvent.click(screen.getByRole('button', { name: '复制邀请文案' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce())
    expect(writeText.mock.calls[0]![0]).not.toContain('积分')
  })

  it('falls back to the account invite code when the invite stats cannot load', async () => {
    vi.spyOn(starApi, 'distribution').mockRejectedValue(new Error('offline'))
    useStarStore.setState({ status: SIGNED_IN, inviteOpen: true } as never)
    render(<StarDialogs />)

    expect(await screen.findByTestId('star-invite-link')).toHaveValue('https://bo.spkx.cn/spkx-auth/invite/FROMSTATUS')
    expect(screen.queryByRole('button', { name: '查看邀请记录' })).not.toBeInTheDocument()
  })

  it('says so instead of an empty link when the account has no invite code', async () => {
    vi.spyOn(starApi, 'distribution').mockRejectedValue(new Error('offline'))
    useStarStore.setState({ status: { ...SIGNED_IN, user: { id: 'u1', nickname: '测试', avatar: null } }, inviteOpen: true } as never)
    render(<StarDialogs />)

    expect(await screen.findByText('邀请功能暂未开启')).toBeInTheDocument()
    expect(screen.queryByTestId('star-invite-link')).not.toBeInTheDocument()
  })

  it('opens the invite records page and closes itself', async () => {
    vi.spyOn(starApi, 'distribution').mockResolvedValue({ invite: INVITE } as never)
    useStarStore.setState({ status: SIGNED_IN, inviteOpen: true } as never)
    render(<StarDialogs />)

    fireEvent.click(await screen.findByRole('button', { name: '查看邀请记录' }))
    expect(useStarStore.getState().inviteOpen).toBe(false)
    expect(useTabStore.getState().tabs.some(tab => tab.type === 'star-page')).toBe(true)
  })
})

describe('quota exhausted pre-send interception', () => {
  const ACTIVE_STAR_STATUS = {
    ...SIGNED_IN,
    provider: { id: 'star-p1', active: true, relayReady: true, mainModel: 'mimo-v2.6-flash' },
  } as unknown as StarStatus

  const FULL_QUOTA: StarQuota = {
    planName: '免费',
    planTier: 'free',
    credits: 10_009_016,
    expiresAt: null,
    normal: { quota: 5, used: 5, period: 'daily', resetAt: '2026-12-13T16:00:00.000Z' },
    premium: { quota: 5, used: 5, period: 'daily', resetAt: '2026-12-13T16:00:00.000Z' },
  }

  it('allows sending immediately when daily quota still has remaining uses', async () => {
    vi.spyOn(starApi, 'quota').mockResolvedValue({
      ...FULL_QUOTA,
      normal: { quota: 5, used: 3, period: 'daily' },
      premium: { quota: 5, used: 3, period: 'daily' },
    })
    useStarStore.setState({ status: ACTIVE_STAR_STATUS } as never)
    render(<StarDialogs />)

    const allowed = await confirmStarQuotaBeforeSend({ modelId: 'mimo-v2.6-flash' })
    expect(allowed).toBe(true)
    expect(screen.queryByTestId('star-quota-confirm-dialog')).not.toBeInTheDocument()
  })

  it('intercepts at 100% quota and lets the user confirm spending credits or upgrade', async () => {
    vi.spyOn(starApi, 'quota').mockResolvedValue(FULL_QUOTA)
    const confirmCredits = vi.spyOn(starApi, 'confirmCredits').mockResolvedValue({ ok: true })
    useStarStore.setState({
      status: ACTIVE_STAR_STATUS,
      catalog: {
        fetchedAt: Date.now(),
        brands: [],
        chat: [{ id: 'mimo-v2.6-flash', name: 'MiMo', brandId: 'mimo', brandName: 'Xiaomi', credits: 2, consumeUnits: 1 }],
        image: [],
        video: [],
        videoLimits: { maxReferenceImages: 0, maxReferenceVideos: 0, mediaTypes: [] },
      },
    } as never)
    render(<StarDialogs />)

    // First attempt: user clicks 升级套餐 -> send is blocked and upgrade dialog opens
    const firstPromise = confirmStarQuotaBeforeSend({ modelId: 'mimo-v2.6-flash' })
    const dialog = await screen.findByTestId('star-quota-confirm-dialog')
    expect(dialog).toHaveTextContent('已用 100%（5/5）')
    expect(dialog).toHaveTextContent('10,009,016 积分')
    expect(dialog).toHaveTextContent('2 积分')
    fireEvent.click(within(dialog).getByRole('button', { name: '升级套餐' }))
    expect(await firstPromise).toBe(false)
    expect(useStarStore.getState().upgradeOpen).toBe('plan')
    useStarStore.setState({ upgradeOpen: false })

    // Second attempt: user clicks 使用积分继续 -> confirms with backend and allows send
    const secondPromise = confirmStarQuotaBeforeSend({ modelId: 'mimo-v2.6-flash' })
    const dialog2 = await screen.findByTestId('star-quota-confirm-dialog')
    fireEvent.click(within(dialog2).getByRole('button', { name: '使用积分继续' }))
    expect(await secondPromise).toBe(true)
    expect(confirmCredits).toHaveBeenCalledOnce()
    expect(screen.queryByTestId('star-quota-confirm-dialog')).not.toBeInTheDocument()
  })

  it('remembers opt-in for the current reset window when the checkbox is ticked', async () => {
    vi.spyOn(starApi, 'quota').mockResolvedValue(FULL_QUOTA)
    const confirmCredits = vi.spyOn(starApi, 'confirmCredits').mockResolvedValue({ ok: true })
    useStarStore.setState({ status: ACTIVE_STAR_STATUS } as never)
    render(<StarDialogs />)

    const first = confirmStarQuotaBeforeSend({ modelId: 'mimo-v2.6-flash' })
    const dialog = await screen.findByTestId('star-quota-confirm-dialog')
    fireEvent.click(within(dialog).getByRole('checkbox'))
    fireEvent.click(within(dialog).getByRole('button', { name: '使用积分继续' }))
    expect(await first).toBe(true)

    // Subsequent send in the same reset window passes without popping again
    const second = await confirmStarQuotaBeforeSend({ modelId: 'mimo-v2.6-flash' })
    expect(second).toBe(true)
    expect(confirmCredits).toHaveBeenCalledTimes(2)
    expect(screen.queryByTestId('star-quota-confirm-dialog')).not.toBeInTheDocument()
  })

  it('blocks without credit continuation when credits are insufficient', async () => {
    vi.spyOn(starApi, 'quota').mockResolvedValue({ ...FULL_QUOTA, credits: 0 })
    useStarStore.setState({ status: ACTIVE_STAR_STATUS } as never)
    render(<StarDialogs />)

    const promise = confirmStarQuotaBeforeSend({ modelId: 'mimo-v2.6-flash' })
    const dialog = await screen.findByTestId('star-quota-confirm-dialog')
    expect(within(dialog).queryByRole('button', { name: '使用积分继续' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '购买积分' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '升级套餐' })).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: '购买积分' }))
    expect(await promise).toBe(false)
    expect(useStarStore.getState().upgradeOpen).toBe('credits')
  })
})
