import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'

vi.mock('@/pages/settings/ChatAppearanceSettings', () => ({ ChatAppearanceSettings: () => null }))

import type { StarQuota, StarStatus } from '@/api/star'
import { useStarStore } from '@/stores/starStore'
import { StarPlanSection } from './StarSettingsSections'

const initialStarState = useStarStore.getState()

const signedIn = { configured: true, baseUrl: '', signedIn: true, user: null } as unknown as StarStatus

const quota = (extra: Partial<StarQuota>) =>
  ({ planName: '免费版', planTier: 'free', credits: 10, expiresAt: null, ...extra }) as StarQuota

// 设置 → 套餐与积分 → 用量：我们只有一种对话额度，只列「高级模型」一行（原来普通、高级两行数字一样）。
describe('StarPlanSection usage', () => {
  afterEach(() => {
    cleanup()
    useStarStore.setState(initialStarState)
  })

  it('lists only 高级模型, with the premium allowance', () => {
    useStarStore.setState({
      status: signedIn,
      quota: quota({ normal: { used: 275, quota: 1000 }, premium: { used: 300, quota: 1000 } }),
      refreshQuota: async () => {},
    } as never)
    render(<StarPlanSection />)

    expect(screen.queryByText('普通模型')).not.toBeInTheDocument()
    expect(screen.getByText('高级模型')).toBeInTheDocument()
    expect(screen.getByText('300 / 1,000')).toBeInTheDocument()
    expect(screen.getAllByRole('progressbar').map(bar => bar.getAttribute('aria-label'))).toEqual(['高级模型用量'])
  })

  it('falls back to the normal allowance when an older server sends no premium one', () => {
    useStarStore.setState({
      status: signedIn,
      quota: quota({ normal: { used: 275, quota: 1000 } }),
      refreshQuota: async () => {},
    } as never)
    render(<StarPlanSection />)

    expect(screen.queryByText('普通模型')).not.toBeInTheDocument()
    expect(screen.getByText('高级模型')).toBeInTheDocument()
    expect(screen.getByText('275 / 1,000')).toBeInTheDocument()
  })
})
