import { cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import '@testing-library/jest-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { starApi, type StarQuota, type StarStatus, type StarUpdateInfo } from '@/api/star'
import { useSettingsStore } from '@/stores/settingsStore'
import { useStarStore } from '@/stores/starStore'
import { useStarUpdateStore } from '@/stores/starUpdateStore'
import { useUIStore } from '@/stores/uiStore'
import { StarAccountDock, starModelUsage, useStarCheckinBannerVisible } from './StarAccountDock'

const initialStarState = useStarStore.getState()
const initialUIState = useUIStore.getState()
const initialSettingsState = useSettingsStore.getState()
const initialStarUpdateState = useStarUpdateStore.getState()

const SIGNED_IN = {
  configured: true,
  baseUrl: '',
  signedIn: true,
  user: { id: 'u1', nickname: '测试用户', avatar: null },
} as unknown as StarStatus

const QUOTA = { planName: '免费版', planTier: 'free', credits: 10, expiresAt: null } as StarQuota

const CURRENT_RELEASE: StarUpdateInfo = { version: null, downloadUrl: null, releaseNotes: '', mandatory: false, publishedAt: null }

beforeEach(() => {
  useStarStore.setState({ status: SIGNED_IN, quota: QUOTA, refreshQuota: async () => {} } as never)
  useUIStore.setState({ toasts: [] })
})

afterEach(() => {
  cleanup()
  useStarStore.setState(initialStarState)
  useUIStore.setState(initialUIState)
  useSettingsStore.setState(initialSettingsState)
  useStarUpdateStore.setState(initialStarUpdateState)
  vi.restoreAllMocks()
})

async function checkForUpdatesFromMenu() {
  render(<StarAccountDock collapsed={false} />)
  fireEvent.click(screen.getByTestId('star-account-chip'))
  fireEvent.click(await screen.findByRole('menuitem', { name: '检查更新' }))
}

it('says the build is current when the console has nothing newer', async () => {
  vi.spyOn(starApi, 'updateInfo').mockResolvedValue(CURRENT_RELEASE)
  await checkForUpdatesFromMenu()

  await waitFor(() => expect(useUIStore.getState().toasts).toEqual([
    expect.objectContaining({ type: 'success', message: '当前已是最新版本' }),
  ]))
})

const NEWER_RELEASE: StarUpdateInfo = { version: '0.2.0', downloadUrl: 'https://star.example.com/download/0.2.0', releaseNotes: '', mandatory: false, publishedAt: null }

it('puts a dot on the settings entry while a newer version is available and opens 关于 from it', () => {
  useSettingsStore.setState({ locale: 'zh' })
  useStarUpdateStore.setState({ latest: { current: '0.1.0', latest: NEWER_RELEASE, hasUpdate: true } })
  render(<StarAccountDock collapsed={false} />)

  const settings = screen.getByTestId('star-settings-button')
  expect(within(settings).getByTestId('star-update-dot')).toBeInTheDocument()
  expect(settings).toHaveAttribute('title', '设置（发现新版本 0.2.0）')
  fireEvent.click(settings)
  expect(useUIStore.getState().pendingSettingsTab).toBe('about')
})

it('shows no dot for a current build, and carries it on the account entry when collapsed', () => {
  useSettingsStore.setState({ locale: 'zh' })
  useStarUpdateStore.setState({ latest: { current: '0.1.0', latest: CURRENT_RELEASE, hasUpdate: false } })
  const { unmount } = render(<StarAccountDock collapsed={false} />)
  expect(screen.queryByTestId('star-update-dot')).not.toBeInTheDocument()
  expect(screen.getByTestId('star-settings-button')).toHaveAttribute('title', '设置')
  unmount()
  useStarUpdateStore.setState({ latest: { current: '0.1.0', latest: NEWER_RELEASE, hasUpdate: true } })
  render(<StarAccountDock collapsed />)
  expect(within(screen.getByTestId('star-account-chip')).getByTestId('star-update-dot')).toBeInTheDocument()
})

it('answers a failed check with a calm notice instead of an error toast', async () => {
  vi.spyOn(starApi, 'updateInfo').mockRejectedValue(new Error('network down'))
  await checkForUpdatesFromMenu()

  await waitFor(() => expect(useUIStore.getState().toasts).toEqual([
    expect.objectContaining({ type: 'info', message: '暂未开放在线更新' }),
  ]))
  expect(useUIStore.getState().toasts.some(toast => toast.type === 'error')).toBe(false)
})

// 外观不再展开子菜单：点一下直接换到下一套配色，菜单留着可以连续点。
it('cycles the palette straight from the 外观 row without opening a submenu', () => {
  useUIStore.setState({ theme: 'dark', followSystemTheme: false })
  render(<StarAccountDock collapsed={false} />)
  fireEvent.click(screen.getByTestId('star-account-chip'))

  const row = screen.getByRole('menuitem', { name: /外观/ })
  expect(row).toHaveTextContent('深色')
  fireEvent.click(row)
  expect(useUIStore.getState().theme).toBe('black')
  expect(screen.getByRole('menuitem', { name: /外观/ })).toHaveTextContent('纯黑')
  expect(screen.queryByRole('menuitem', { name: '跟随系统' })).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('menuitem', { name: /外观/ }))
  expect(useUIStore.getState().theme).toBe('white')
  fireEvent.click(screen.getByRole('menuitem', { name: /外观/ }))
  expect(useUIStore.getState().theme).toBe('dark')
})

it('leaves follow-system for the next palette after the one the system resolved to', () => {
  useUIStore.setState({ theme: 'white', followSystemTheme: true })
  render(<StarAccountDock collapsed={false} />)
  fireEvent.click(screen.getByTestId('star-account-chip'))

  const row = screen.getByRole('menuitem', { name: /外观/ })
  expect(row).toHaveTextContent('跟随系统')
  fireEvent.click(row)
  expect(useUIStore.getState().theme).toBe('dark')
  expect(useUIStore.getState().followSystemTheme).toBe(false)
})

// 加油站、成长计划打开签到面板，去邀约打开邀请面板；菜单本身不再直接签到或复制文案。
it.each([
  [/加油站/, 'checkinOpen'],
  [/成长计划/, 'checkinOpen'],
  [/去邀约/, 'inviteOpen'],
] as const)('opens its own panel from the %s row', (name, flag) => {
  const checkin = vi.spyOn(starApi, 'checkin')
  render(<StarAccountDock collapsed={false} />)
  fireEvent.click(screen.getByTestId('star-account-chip'))

  fireEvent.click(screen.getByRole('menuitem', { name }))
  expect(useStarStore.getState()[flag]).toBe(true)
  expect(checkin).not.toHaveBeenCalled()
  expect(screen.queryByRole('menuitem', { name })).not.toBeInTheDocument()
})

// 用量从一行「今日对话已用 30%」换成苹果风格的彩色进度条，百分比仍然写在旁边。
// 我们只有一种对话额度（高级模型），所以只画「高级模型」这一条。
it('draws the day\'s usage as one spectrum bar for 高级模型', () => {
  useStarStore.setState({ quota: { ...QUOTA, normal: { used: 30, quota: 100 }, premium: { used: 30, quota: 100 } } as StarQuota })
  const first = render(<StarAccountDock collapsed={false} />)
  fireEvent.click(screen.getByTestId('star-account-chip'))

  const meters = screen.getByTestId('star-usage-meters')
  const bar = within(meters).getByRole('progressbar')
  expect(bar).toHaveAccessibleName('高级模型用量')
  expect(bar).toHaveAttribute('aria-valuenow', '30')
  expect(bar.querySelector('[data-progress-fill="spectrum"]')).not.toBeNull()
  expect(meters).toHaveTextContent('已用 30%')
  expect(meters).not.toHaveTextContent('今日对话')
  first.unmount()

  // 普通次数与高级次数不一样时也只有一条，量的是高级模型。
  useStarStore.setState({ quota: { ...QUOTA, normal: { used: 30, quota: 100 }, premium: { used: 9, quota: 10 } } as StarQuota })
  const second = render(<StarAccountDock collapsed={false} />)
  fireEvent.click(screen.getByTestId('star-account-chip'))
  const bars = within(screen.getByTestId('star-usage-meters')).getAllByRole('progressbar')
  expect(bars.map(item => item.getAttribute('aria-label'))).toEqual(['高级模型用量'])
  expect(bars[0]).toHaveAttribute('aria-valuenow', '90')
  second.unmount()

  // 老服务端只给普通次数：照样有这一条。
  useStarStore.setState({ quota: { ...QUOTA, normal: { used: 5, quota: 20 } } as StarQuota })
  render(<StarAccountDock collapsed={false} />)
  fireEvent.click(screen.getByTestId('star-account-chip'))
  const fallback = within(screen.getByTestId('star-usage-meters')).getByRole('progressbar')
  expect(fallback).toHaveAccessibleName('高级模型用量')
  expect(fallback).toHaveAttribute('aria-valuenow', '25')
})

it.each([
  [{ normal: { used: 1, quota: 4 }, premium: { used: 3, quota: 4 } }, { used: 3, quota: 4 }],
  [{ normal: { used: 1, quota: 4 } }, { used: 1, quota: 4 }],
  [{}, undefined],
])('starModelUsage(%j) reads the premium allowance first', (quota, expected) => {
  expect(starModelUsage(quota as StarQuota)).toEqual(expected)
  expect(starModelUsage(null)).toBeUndefined()
})

// 运营关掉签到时（desktop_checkin_enabled=false）不再挂横幅催用户去点一个会被拒的按钮。
it('hides the check-in banner while check-in is switched off', () => {
  useStarStore.setState({ quota: { ...QUOTA, checkin: { checked: false, times: 0, credits: 0, enabled: false } } as StarQuota })
  expect(renderHook(() => useStarCheckinBannerVisible()).result.current).toBe(false)
  useStarStore.setState({ quota: { ...QUOTA, checkin: { checked: false, times: 0, credits: 10, enabled: true } } as StarQuota })
  expect(renderHook(() => useStarCheckinBannerVisible()).result.current).toBe(true)
})
