import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Fuel,
  Gift,
  LogIn,
  LogOut,
  MessageSquareText,
  Palette,
  RefreshCw,
  Settings,
  TrendingUp,
  X,
} from 'lucide-react'
import { getDesktopHost } from '../../lib/desktopHost'
import { useSettingsStore } from '../../stores/settingsStore'
import { useTabStore, SETTINGS_TAB_ID } from '../../stores/tabStore'
import { useUIStore } from '../../stores/uiStore'
import { useTranslation } from '../../i18n'
import { displayStarVersion, STAR_UPDATE_CURRENT_TEXT, STAR_UPDATE_UNAVAILABLE_TEXT } from '../../lib/starUpdate'
import { useStarUpdateStore } from '../../stores/starUpdateStore'
import { formatStarCredits, starUserName, useStarStore } from '../../stores/starStore'
import { useStarBrand } from '../../stores/starBrandStore'
import { Progress } from '../ui/Progress'
import { STAR_WEB_HOME } from './starWeb'
import type { ThemeMode } from '../../types/settings'
import type { StarQuota, StarUsage } from '../../api/star'
import { normalizeThemeMode } from '../../theme/systemAppearance'

/** STAR's two palettes, plus following the OS. */
/** 「外观」一点就换到下一套配色：深色 → 纯黑 → 浅色 → 深色，不再弹出子菜单。 */
export const THEME_CYCLE: { value: 'dark' | 'black' | 'white'; label: string }[] = [
  { value: 'dark', label: '深色' },
  { value: 'black', label: '纯黑' },
  { value: 'white', label: '浅色' },
]

/** 当前配色的下一套；跟随系统时从它此刻解析出的配色往下数。 */
export function nextThemeInCycle(applied: ThemeMode): (typeof THEME_CYCLE)[number] {
  const index = THEME_CYCLE.findIndex(item => item.value === normalizeThemeMode(applied))
  return THEME_CYCLE[(index + 1) % THEME_CYCLE.length]!
}

export function StarAvatar({ size = 26, name, src }: { size?: number; name: string; src?: string | null }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--color-brand)] font-semibold text-[var(--color-on-primary)]"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.46) }}
    >
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : (name.trim().slice(0, 1).toUpperCase() || 'S')}
    </span>
  )
}

function toast(type: 'success' | 'error' | 'info' | 'warning', message: string) {
  useUIStore.getState().addToast({ type, message })
}

function openSettings() {
  useTabStore.getState().openTab(SETTINGS_TAB_ID, '设置', 'settings')
}

/** Settings → 关于, where the new version can be downloaded. */
function openAboutSettings() {
  useUIStore.getState().setPendingSettingsTab('about')
  openSettings()
}

/** The newer STAR release the last check found (no `v` prefix), or null. */
function useAvailableStarUpdate(): string | null {
  return useStarUpdateStore(s => (s.latest?.hasUpdate && s.latest.latest.version ? displayStarVersion(s.latest.latest.version) : null))
}

/** The dot on the settings / account entry while a newer version is available. */
function UpdateDot() {
  return <span data-testid="star-update-dot" aria-hidden="true" className="pointer-events-none absolute right-[4px] top-[4px] h-[7px] w-[7px] rounded-full bg-[var(--color-brand)]" />
}

/**
 * The sidebar foot: the STAR account (avatar, name, plan) with its menu, and
 * the settings button. Signed out it offers sign-in instead.
 */
export function StarAccountDock({ collapsed, version }: { collapsed: boolean; version?: string | null }) {
  const brand = useStarBrand()
  const status = useStarStore(s => s.status)
  const quota = useStarStore(s => s.quota)
  const sessionExpired = useStarStore(s => s.sessionExpired)
  const openLogin = useStarStore(s => s.openLogin)
  const [menuOpen, setMenuOpen] = useState(false)
  const anchorRef = useRef<HTMLButtonElement>(null)
  const name = starUserName(status)
  const availableUpdate = useAvailableStarUpdate()
  // Collapsed, the settings button is hidden: the account entry carries the dot.
  const collapsedUpdateDot = collapsed && availableUpdate ? <UpdateDot /> : null

  if (!status?.signedIn) {
    return (
      <div className={`flex min-w-0 flex-1 items-center ${collapsed ? 'justify-center' : 'gap-1'}`}>
        <button
          type="button"
          onClick={openLogin}
          title={collapsed ? `登录 ${brand.name}` : undefined}
          className={`relative flex items-center gap-2 rounded-[var(--radius-sm)] text-[13px] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-sidebar-item-hover)] hover:text-[var(--color-text-primary)] ${collapsed ? 'h-9 w-9 justify-center' : 'h-[30px] min-w-0 flex-1 px-2'}`}
        >
          <LogIn size={16} strokeWidth={1.75} className="shrink-0 text-[var(--color-brand)]" aria-hidden="true" />
          {!collapsed && <span className="truncate">登录 {brand.name} 账号</span>}
          {collapsedUpdateDot}
        </button>
        {!collapsed && <SettingsButton version={version} />}
      </div>
    )
  }

  return (
    <div className={`flex min-w-0 flex-1 items-center ${collapsed ? 'justify-center' : 'gap-1'}`}>
      <button
        ref={anchorRef}
        type="button"
        data-testid="star-account-chip"
        onClick={() => setMenuOpen(open => !open)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title={collapsed ? name : undefined}
        className={`relative flex min-w-0 items-center gap-2 rounded-[var(--radius-sm)] text-left transition-colors hover:bg-[var(--color-sidebar-item-hover)] ${collapsed ? 'h-9 w-9 justify-center' : 'h-[34px] flex-1 px-1.5'}`}
      >
        <StarAvatar name={name} src={status.user?.avatar} />
        {collapsedUpdateDot}
        {!collapsed && (
          <>
            {/* 与 Claude 桌面端一致（2026-12-06 用户要求）：头像 + 名称 · 套餐，右侧下拉箭头。 */}
            <span className="flex min-w-0 flex-1 items-baseline gap-1 text-[13px] leading-5">
              <span className="min-w-0 truncate font-medium text-[var(--color-text-primary)]">{name}</span>
              <span className="shrink-0 truncate text-[12px] text-[var(--color-text-tertiary)]">· {sessionExpired ? '登录已失效' : quota?.planName ?? '…'}</span>
            </span>
            <ChevronDown size={14} strokeWidth={1.75} className="shrink-0 text-[var(--color-text-tertiary)]" aria-hidden="true" />
          </>
        )}
      </button>
      {/* 签到 and 充值 live in the account menu (加油站 row, 购买积分 card) since 2026-12. */}
      {!collapsed && <SettingsButton version={version} />}
      {menuOpen && <StarUserMenu anchor={anchorRef.current} onClose={() => setMenuOpen(false)} />}
    </div>
  )
}

const CHECKIN_BANNER_DISMISSED_KEY = 'star.checkinBanner.dismissedOn'

/** Today in local time, as the banner's dismissal remembers it. */
function localDay(): string {
  const now = new Date()
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`
}

function readDismissedDay(): string | null {
  try {
    return localStorage.getItem(CHECKIN_BANNER_DISMISSED_KEY)
  } catch {
    return null
  }
}

// One value for the banner and the sidebar that makes room for it.
let checkinBannerDismissedOn = readDismissedDay()
const checkinBannerListeners = new Set<() => void>()

function dismissCheckinBannerForToday() {
  checkinBannerDismissedOn = localDay()
  try {
    localStorage.setItem(CHECKIN_BANNER_DISMISSED_KEY, checkinBannerDismissedOn)
  } catch {
    // Unwritable storage: the banner still hides until the app restarts.
  }
  checkinBannerListeners.forEach(listener => listener())
}

function subscribeCheckinBanner(listener: () => void) {
  checkinBannerListeners.add(listener)
  return () => { checkinBannerListeners.delete(listener) }
}

/**
 * Whether the sidebar shows the check-in banner: signed in, today's check-in
 * not done, and the banner not closed today.
 */
export function useStarCheckinBannerVisible(): boolean {
  const signedIn = useStarStore(s => s.status?.signedIn === true)
  const pending = useStarStore(s => s.quota?.checkin?.checked === false && s.quota.checkin.enabled !== false)
  const dismissedOn = useSyncExternalStore(subscribeCheckinBanner, () => checkinBannerDismissedOn)
  return signedIn && pending && dismissedOn !== localDay()
}

/**
 * The sidebar's check-in banner, above the account, where it is hard to miss.
 * Its 签到 opens the same check-in panel as the account menu (StarDialogs), so
 * the streak and the week show before the claim. Closing it hides it for the
 * rest of the day.
 */
export function StarCheckinBanner() {
  const times = useStarStore(s => s.quota?.checkin?.times ?? 0)
  return (
    <div
      role="region"
      aria-label="每日签到"
      data-testid="star-checkin-banner"
      className="mb-2 flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-brand-soft)] py-2 pl-2.5 pr-1.5"
    >
      <Gift size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-[var(--color-brand)]" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-[var(--color-text-primary)]">每日签到领积分</div>
        <div className="truncate text-[11px] text-[var(--color-text-tertiary)]">
          {times > 0 ? `已连签 ${times} 天，连签奖励更高` : '连签奖励更高'}
        </div>
      </div>
      <button
        type="button"
        onClick={() => useStarStore.getState().openCheckin()}
        className="h-[26px] shrink-0 rounded-[var(--radius-full)] bg-[var(--color-btn-primary-bg)] px-2.5 text-[12px] font-medium text-[var(--color-btn-primary-fg)] transition-colors hover:bg-[var(--color-btn-primary-hover)]"
      >
        签到
      </button>
      <button
        type="button"
        onClick={dismissCheckinBannerForToday}
        aria-label="今天不再提示"
        title="今天不再提示"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-tertiary)] transition-colors hover:bg-[var(--color-sidebar-item-hover)] hover:text-[var(--color-text-primary)]"
      >
        <X size={13} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  )
}

/** Share of a daily allowance already used, 0–100. */
export function usageRatio(usage: { used: number; quota: number }): number {
  if (!usage.quota || usage.quota <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((usage.used / usage.quota) * 100)))
}

/**
 * 对话次数只有一种额度：高级模型（后端的普通/高级次数相同）。界面只列这一条，
 * 老服务端没给 premium 时退回 normal。
 */
export function starModelUsage(quota: Pick<StarQuota, 'normal' | 'premium'> | null | undefined): StarUsage | undefined {
  return quota?.premium ?? quota?.normal
}

/** Share of a daily allowance already used, as the account menu shows it: `20%`. */
export function usagePercent(usage: { used: number; quota: number }): string {
  return `${usageRatio(usage)}%`
}

/** 账户菜单里的一条用量：名称、百分比、已用/总额与彩色进度条。 */
function StarUsageMeter({ label, usage }: { label: string; usage: { used: number; quota: number } }) {
  const detail =
    usage.quota > 0
      ? `已用 ${usagePercent(usage)}（${usage.used}/${usage.quota}）`
      : usage.quota < 0
        ? '不限次数'
        : `已用 ${usagePercent(usage)}`
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-[11px] text-[var(--color-text-tertiary)]">
        <span>{label}</span>
        <span className="tabular-nums">{detail}</span>
      </div>
      <Progress tone="spectrum" size="sm" value={usageRatio(usage)} label={`${label}用量`} />
    </div>
  )
}

function SettingsButton({ version }: { version?: string | null }) {
  const t = useTranslation()
  const label = t('sidebar.settings')
  const update = useAvailableStarUpdate()
  const found = update ? t('update.starFound', { version: update }) : null
  return (
    <button
      type="button"
      data-testid="star-settings-button"
      onClick={update ? openAboutSettings : openSettings}
      aria-label={found ? `${label}（${found}）` : label}
      title={found ? `${label}（${found}）` : version ? `${label}（v${version}）` : label}
      className="relative inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-tertiary)] transition-colors hover:bg-[var(--color-sidebar-item-hover)] hover:text-[var(--color-text-primary)]"
    >
      <Settings size={16} strokeWidth={1.75} aria-hidden="true" />
      {update ? <UpdateDot /> : null}
    </button>
  )
}

function MenuRow({ icon, label, hint, chevron, onClick }: { icon: ReactNode; label: string; hint?: string; chevron?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex h-8 w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 text-left text-[13px] text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-surface-hover)]"
    >
      <span className="flex h-4 w-4 shrink-0 items-center justify-center text-[var(--color-text-secondary)]">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint ? <span className="shrink-0 text-[12px] text-[var(--color-text-tertiary)]">{hint}</span> : null}
      {chevron ? <ChevronRight size={14} className="shrink-0 text-[var(--color-text-tertiary)]" aria-hidden="true" /> : null}
    </button>
  )
}

function StarUserMenu({ anchor, onClose }: { anchor: HTMLElement | null; onClose: () => void }) {
  const brand = useStarBrand()
  const status = useStarStore(s => s.status)
  const quota = useStarStore(s => s.quota)
  const modelUsage = starModelUsage(quota)
  const sessionExpired = useStarStore(s => s.sessionExpired)
  const appliedTheme = useUIStore(s => s.theme)
  const followSystem = useUIStore(s => s.followSystemTheme)
  const themeHint = followSystem ? '跟随系统' : THEME_CYCLE.find(item => item.value === normalizeThemeMode(appliedTheme))?.label
  const panelRef = useRef<HTMLDivElement>(null)
  const name = starUserName(status)
  const availableUpdate = useAvailableStarUpdate()

  useEffect(() => {
    void useStarStore.getState().refreshQuota()
  }, [])

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (panelRef.current?.contains(target) || anchor?.contains(target)) return
      onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [anchor, onClose])

  const rect = anchor?.getBoundingClientRect()
  const left = Math.max(8, rect?.left ?? 8)
  const bottom = rect ? Math.max(8, window.innerHeight - rect.top + 6) : 56
  const run = (action: () => void | Promise<void>) => () => {
    onClose()
    void action()
  }

  // 签到与邀约都打开独立面板（StarDialogs），不再直接签到或把邀请文案塞进剪贴板。
  const checkin = () => useStarStore.getState().openCheckin()
  const invite = () => useStarStore.getState().openInvite()
  const checkUpdate = async () => {
    try {
      const result = await useStarUpdateStore.getState().refresh()
      if (!result.hasUpdate) {
        toast('success', STAR_UPDATE_CURRENT_TEXT)
        return
      }
      useUIStore.getState().setPendingSettingsTab('about')
      openSettings()
    } catch {
      // The console could not answer: a calm notice, not an error.
      toast('info', STAR_UPDATE_UNAVAILABLE_TEXT)
    }
  }

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      data-testid="star-user-menu"
      className="fixed z-[var(--z-dropdown)] w-[260px] rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-container-lowest)] p-1.5 shadow-[var(--shadow-dropdown)]"
      style={{ left, bottom }}
    >
      {/* Claude-desktop style header: who and which plan, in two quiet lines. */}
      <div data-testid="star-user-menu-header" className="flex flex-col px-2.5 pb-1.5 pt-1.5 text-[12px] leading-[18px] text-[var(--color-text-tertiary)]">
        <span className="min-w-0 truncate">{name}</span>
        <span className="min-w-0 truncate">{sessionExpired ? '登录已失效' : quota?.planName ?? '…'}</span>
      </div>
      {sessionExpired ? (
        <div data-testid="star-session-expired" className="mx-1 mb-1.5 flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5">
          <span className="text-[13px] font-medium text-[var(--color-text-primary)]">登录已失效</span>
          <span className="text-[12px] leading-[18px] text-[var(--color-text-secondary)]">套餐、积分和今日用量暂时读不到，重新登录后就会显示。</span>
          <button type="button" onClick={run(() => useStarStore.getState().openLogin())} className="h-7 rounded-[var(--radius-sm)] bg-[var(--color-btn-primary-bg)] text-[12px] font-medium text-[var(--color-btn-primary-fg)] transition-colors hover:bg-[var(--color-btn-primary-hover)]">重新登录</button>
        </div>
      ) : (
      <div className="mx-1 mb-1.5 grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5">
          <span className="text-[11px] text-[var(--color-text-tertiary)]">套餐</span>
          <span className="truncate text-[14px] font-semibold text-[var(--color-text-primary)]">{quota?.planName ?? '—'}</span>
          <button type="button" onClick={run(() => useStarStore.getState().openUpgrade('plan'))} className="mt-1 h-7 rounded-[var(--radius-sm)] bg-[var(--color-btn-primary-bg)] text-[12px] font-medium text-[var(--color-btn-primary-fg)] transition-colors hover:bg-[var(--color-btn-primary-hover)]">升级套餐</button>
        </div>
        <div className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5">
          <span className="text-[11px] text-[var(--color-text-tertiary)]">积分余额</span>
          <span className="truncate text-[14px] font-semibold tabular-nums text-[var(--color-text-primary)]">{formatStarCredits(quota?.credits)}</span>
          <button type="button" onClick={run(() => useStarStore.getState().openUpgrade('credits'))} className="mt-1 h-7 rounded-[var(--radius-sm)] border border-[var(--color-border)] text-[12px] text-[var(--color-text-primary)] hover:bg-[var(--color-surface-hover)]">购买积分</button>
        </div>
      </div>
      )}
      {modelUsage ? (
        // 苹果风格的彩色用量条，只有「高级模型」这一条（见 starModelUsage）。
        <div data-testid="star-usage-meters" className="mx-2 mb-1.5 flex flex-col gap-2">
          <StarUsageMeter label="高级模型" usage={modelUsage} />
        </div>
      ) : null}
      <div className="my-1 h-px bg-[var(--color-border)]" />
      <MenuRow icon={<Fuel size={15} />} label={`${brand.name} 加油站`} hint={quota?.checkin?.checked ? '今日已签到' : '签到领积分'} chevron onClick={run(checkin)} />
      <MenuRow icon={<Gift size={15} />} label="去邀约" hint="邀请好友得积分" chevron onClick={run(invite)} />
      <MenuRow icon={<TrendingUp size={15} />} label="成长计划" hint={quota?.checkin ? `已连签 ${quota.checkin.times} 天` : '连签奖励更高'} chevron onClick={run(checkin)} />
      <div className="my-1 h-px bg-[var(--color-border)]" />
      <MenuRow icon={<Settings size={15} />} label="设置" hint="Ctrl+," onClick={run(openSettings)} />
      {/* 点一下直接换到下一套配色；菜单不关，连续点就能挨个看。 */}
      <MenuRow icon={<Palette size={15} />} label="外观" hint={themeHint} onClick={() => void useSettingsStore.getState().setTheme(nextThemeInCycle(appliedTheme).value)} />
      <MenuRow icon={<FlaskConical size={15} />} label={`${brand.name} 插件与能力测试`} onClick={run(() => useStarStore.getState().openStarPlugins())} />
      <MenuRow icon={<MessageSquareText size={15} />} label="意见反馈" onClick={run(() => useStarStore.getState().openFeedback())} />
      <MenuRow icon={<RefreshCw size={15} />} label="检查更新" hint={availableUpdate ? `发现新版本 ${availableUpdate}` : undefined} onClick={run(checkUpdate)} />
      <div className="my-1 h-px bg-[var(--color-border)]" />
      <MenuRow icon={<LogOut size={15} />} label="退出登录" onClick={run(async () => {
        await useStarStore.getState().logout()
        toast('info', `已退出 ${brand.name} 账号`)
      })} />
      {status?.baseUrl ? (
        <button
          type="button"
          onClick={run(() => getDesktopHost().shell.open(STAR_WEB_HOME).catch(() => undefined))}
          className="mt-1 w-full px-2.5 pb-1 text-left text-[11px] text-[var(--color-text-tertiary)] hover:text-[var(--color-text-secondary)]"
        >
          打开 {brand.name} 网页版
        </button>
      ) : null}
    </div>,
    document.body,
  )
}
