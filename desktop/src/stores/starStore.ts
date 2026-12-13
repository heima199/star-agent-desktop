import { create } from 'zustand'
import { MARKET_TAB_ID, useTabStore } from './tabStore'
import {
  starApi,
  starErrorText,
  type StarCatalog,
  type StarCheckRun,
  type StarDesktopConfig,
  type StarMediaTask,
  type StarQuota,
  type StarStatus,
} from '../api/star'
import { setStarServiceAddressSource } from '../lib/starServiceAddress'
import { getStarBrandName, useStarBrandStore } from './starBrandStore'

/** Mode of the STAR shell (Work / Code / Design): the sidebar nav and the home page. */
export type StarMode = 'work' | 'code' | 'design'

const MODE_STORAGE_KEY = 'cc-haha.star.mode'
const MASCOT_STORAGE_KEY = 'cc-haha.star.composerMascot'
const CREDITS_AUTO_CONFIRM_KEY = 'cc-haha.star.creditsAutoConfirm'

let quotaCheckInFlight = false

export type StarQuotaConfirmPrompt = {
  periodLabel: string
  used: number
  quota: number
  remaining: number
  consumeUnits: number
  estimatedCredits: number
  credits: number
  canUseCredits: boolean
  serverMessage?: string
  blockingSend: boolean
  rememberKey: string | null
  resolve?: (allow: boolean) => void
}

function shanghaiDayKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

function readAutoConfirmKey(): string | null {
  try {
    return window.localStorage.getItem(CREDITS_AUTO_CONFIRM_KEY)
  } catch {
    return null
  }
}

function writeAutoConfirmKey(key: string | null): void {
  try {
    if (key) window.localStorage.setItem(CREDITS_AUTO_CONFIRM_KEY, key)
    else window.localStorage.removeItem(CREDITS_AUTO_CONFIRM_KEY)
  } catch {
    // Ignore private/unavailable storage.
  }
}

export function clearStarCreditsAutoConfirm(): void {
  writeAutoConfirmKey(null)
}

function resolveStarModelPricing(catalog: StarCatalog | null, modelId?: string | null): {
  consumeUnits: number
  estimatedCredits: number
} {
  const needle = modelId?.trim() ?? ''
  const models = catalog?.chat ?? []
  const matched = needle
    ? models.find(item => item.id === needle)
      ?? models.find(item => item.id.toLowerCase() === needle.toLowerCase())
    : undefined
  const rawUnits = Number(matched?.consumeUnits)
  const consumeUnits = Number.isFinite(rawUnits) && rawUnits >= 1 ? Math.min(10, Math.trunc(rawUnits)) : 1
  const rawUnitPrice = Number(matched?.credits)
  const unitPrice = Number.isFinite(rawUnitPrice) && rawUnitPrice > 0 ? rawUnitPrice : 1
  return {
    consumeUnits,
    estimatedCredits: unitPrice * consumeUnits,
  }
}

function buildQuotaPromptFromState(
  status: StarStatus | null,
  quota: StarQuota,
  catalog: StarCatalog | null,
  options?: { modelId?: string | null; blockingSend?: boolean; serverMessage?: string },
): Omit<StarQuotaConfirmPrompt, 'resolve'> | null {
  const usage = quota.premium ?? quota.normal
  if (!usage || usage.quota < 0) return null
  const { consumeUnits, estimatedCredits } = resolveStarModelPricing(
    catalog,
    options?.modelId ?? status?.provider?.mainModel,
  )
  const remaining = usage.quota > 0 ? Math.max(0, usage.quota - usage.used) : 0
  if (usage.quota > 0 && remaining >= consumeUnits) return null

  const credits = quota.credits !== null && quota.credits !== undefined && Number.isFinite(quota.credits)
    ? Math.max(0, quota.credits)
    : 0
  const periodLabel = usage.period === 'monthly' ? '本月' : '今日'
  const userKey = status?.user?.id || status?.user?.email || status?.user?.phone || 'signed-in'
  const windowKey = usage.resetAt || shanghaiDayKey()
  return {
    periodLabel,
    used: Math.max(0, usage.used),
    quota: Math.max(0, usage.quota),
    remaining,
    consumeUnits,
    estimatedCredits,
    credits,
    canUseCredits: credits >= estimatedCredits,
    serverMessage: options?.serverMessage,
    blockingSend: options?.blockingSend !== false,
    rememberKey: `${userKey}|${usage.period || 'daily'}|${windowKey}`,
  }
}

function isUsingStarProvider(status: StarStatus | null, providerId?: string | null): boolean {
  if (!status?.signedIn || !status.provider) return false
  if (providerId && status.provider.id) return providerId === status.provider.id
  return status.provider.active === true
}

/**
 * The composer mascot is off unless the user turned it on (设置 › 外观 ›
 * 输入框角色). It used to be on by default; a stored '1' or '0' keeps meaning
 * what the user chose, and no stored value now means hidden.
 */
function readMascotEnabled(): boolean {
  try {
    return window.localStorage.getItem(MASCOT_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

const REPLY_TIPS_STORAGE_KEY = 'cc-haha.star.replyTips'

/** Tips while STAR replies are on unless the user turned them off. */
function readReplyTipsEnabled(): boolean {
  try {
    return window.localStorage.getItem(REPLY_TIPS_STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}

function readMode(): StarMode {
  try {
    const value = window.localStorage.getItem(MODE_STORAGE_KEY)
    // The retired Chat and Design modes (and anything unknown) land on Work.
    return value === 'code' ? value : 'work'
  } catch {
    return 'work'
  }
}

type StarState = {
  status: StarStatus | null
  quota: StarQuota | null
  /**
   * The service rejected the saved token (401) although the local session file
   * still says signed in: plan and credits cannot be read until the user signs
   * in again. Cleared by the next quota that loads, sign-in and sign-out.
   */
  sessionExpired: boolean
  catalog: StarCatalog | null
  tasks: StarMediaTask[]
  runningTasks: number
  check: StarCheckRun | null
  /** Operator config from the STAR console (关于 / support / legal / 推荐). */
  desktopConfig: StarDesktopConfig | null
  loadDesktopConfig: (force?: boolean) => Promise<StarDesktopConfig | null>
  mode: StarMode
  /** The animated character on the composer's top-right corner. */
  mascotEnabled: boolean
  setMascotEnabled: (enabled: boolean) => void
  /** Usage tips under the status line while a reply runs. */
  replyTipsEnabled: boolean
  setReplyTipsEnabled: (enabled: boolean) => void
  loginOpen: boolean
  upgradeOpen: false | 'plan' | 'credits'
  feedbackOpen: boolean
  /** 签到面板（账户菜单「加油站」「成长计划」打开）。 */
  checkinOpen: boolean
  /** 邀请好友面板（账户菜单「去邀约」打开）。 */
  inviteOpen: boolean
  /** 套餐次数用满 100% 时的拦截确认弹窗。 */
  quotaPrompt: StarQuotaConfirmPrompt | null
  statusError: string | null
  /** The extensions page should open on its STAR section (consumed once). */
  pendingStarSection: boolean
  refreshStatus: () => Promise<StarStatus | null>
  refreshQuota: () => Promise<void>
  loadCatalog: (force?: boolean) => Promise<void>
  refreshTasks: () => Promise<void>
  upsertTask: (task: StarMediaTask) => void
  removeTask: (id: string) => void
  setCheck: (run: StarCheckRun | null) => void
  setMode: (mode: StarMode) => void
  openLogin: () => void
  closeLogin: () => void
  /** The first known status of this launch already decided whether the sign-in opens by itself. */
  startupLoginHandled: boolean
  /** Opens the sign-in once per launch when the first known status is signed out (useStarSync). */
  promptStartupLogin: (status: StarStatus | null) => void
  openUpgrade: (kind: 'plan' | 'credits') => void
  closeUpgrade: () => void
  openFeedback: () => void
  closeFeedback: () => void
  openCheckin: () => void
  closeCheckin: () => void
  openInvite: () => void
  closeInvite: () => void
  confirmQuotaBeforeSend: (options?: { modelId?: string | null; providerId?: string | null }) => Promise<boolean>
  openQuotaConfirmFromError: (serverMessage?: string, modelId?: string | null) => Promise<void>
  resolveQuotaConfirm: (allow: boolean, options?: { rememberToday?: boolean; openUpgrade?: 'plan' | 'credits' }) => Promise<void>
  openStarPlugins: () => void
  consumeStarSection: () => boolean
  signedIn: (status: StarStatus) => void
  logout: () => Promise<void>
}

export const useStarStore = create<StarState>((set, get) => ({
  status: null,
  quota: null,
  sessionExpired: false,
  catalog: null,
  tasks: [],
  runningTasks: 0,
  check: null,
  desktopConfig: null,
  loadDesktopConfig: async (force = false) => {
    if (get().desktopConfig && !force) return get().desktopConfig
    try {
      const desktopConfig = await starApi.desktopConfig(force)
      set({ desktopConfig })
      return desktopConfig
    } catch {
      return get().desktopConfig
    }
  },
  mode: readMode(),
  mascotEnabled: readMascotEnabled(),
  setMascotEnabled: (enabled) => {
    try {
      window.localStorage.setItem(MASCOT_STORAGE_KEY, enabled ? '1' : '0')
    } catch {
      // Private storage unavailable: the choice lasts for this window only.
    }
    set({ mascotEnabled: enabled })
  },
  replyTipsEnabled: readReplyTipsEnabled(),
  setReplyTipsEnabled: (enabled) => {
    try {
      window.localStorage.setItem(REPLY_TIPS_STORAGE_KEY, enabled ? '1' : '0')
    } catch {
      // Private storage unavailable: the choice lasts for this window only.
    }
    set({ replyTipsEnabled: enabled })
  },
  loginOpen: false,
  upgradeOpen: false,
  feedbackOpen: false,
  checkinOpen: false,
  inviteOpen: false,
  quotaPrompt: null,
  statusError: null,
  pendingStarSection: false,

  refreshStatus: async () => {
    try {
      const status = await starApi.status()
      set({ status, statusError: null })
      return status
    } catch (error) {
      set({ statusError: starErrorText(error) })
      return null
    }
  },

  refreshQuota: async () => {
    if (!get().status?.signedIn) {
      set({ quota: null, sessionExpired: false })
      return
    }
    try {
      set({ quota: await starApi.quota(), sessionExpired: false })
    } catch (error) {
      // A rejected token means the session expired on the service side. The
      // local status still reads signed in, so say so instead of leaving the
      // plan and credits blank.
      if ((error as { status?: number })?.status === 401) {
        set({ quota: null, sessionExpired: true })
        void get().refreshStatus()
      }
    }
  },

  loadCatalog: async (force = false) => {
    try {
      const { catalog } = force ? await starApi.refreshCatalog() : await starApi.catalog()
      if (catalog) set({ catalog })
    } catch {
      // Keep the previous catalog; the picker falls back to slot models.
    }
  },

  refreshTasks: async () => {
    try {
      const { tasks, running } = await starApi.tasks(200)
      set({ tasks, runningTasks: running })
    } catch {
      // The task center shows the last known list.
    }
  },

  upsertTask: (task) => {
    const tasks = get().tasks.filter(item => item.id !== task.id)
    set({ tasks: [task, ...tasks].sort((a, b) => b.createdAt - a.createdAt) })
  },

  removeTask: (id) => set({ tasks: get().tasks.filter(item => item.id !== id) }),

  setCheck: (check) => set({ check }),

  setMode: (mode) => {
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, mode)
    } catch {
      // Private storage unavailable: the choice lasts for this window only.
    }
    set({ mode })
  },

  openLogin: () => set({ loginOpen: true }),
  closeLogin: () => set({ loginOpen: false }),
  startupLoginHandled: false,
  promptStartupLogin: (status) => {
    // Still loading, or the status could not be read: a later answer decides.
    if (!status || get().startupLoginHandled) return
    // 「暂不登录」 or Esc only closes it: nothing opens it by itself again until the next launch.
    set(status.configured && !status.signedIn ? { startupLoginHandled: true, loginOpen: true } : { startupLoginHandled: true })
  },
  openUpgrade: (kind) => set({ upgradeOpen: kind }),
  closeUpgrade: () => set({ upgradeOpen: false }),
  openFeedback: () => set({ feedbackOpen: true }),
  closeFeedback: () => set({ feedbackOpen: false }),
  openCheckin: () => set({ checkinOpen: true }),
  closeCheckin: () => set({ checkinOpen: false }),
  openInvite: () => set({ inviteOpen: true }),
  closeInvite: () => set({ inviteOpen: false }),
  confirmQuotaBeforeSend: async (options) => {
    const initial = get()
    if (!isUsingStarProvider(initial.status, options?.providerId)) return true
    // 已有拦截弹窗打开或正在拉取额度时直接阻止重复发送，不叠弹窗也不绕过拦截。
    if (initial.quotaPrompt || quotaCheckInFlight) return false

    quotaCheckInFlight = true
    let latestQuota = initial.quota
    try {
      try {
        const fresh = await starApi.quota()
        if (fresh) {
          latestQuota = fresh
          set({ quota: fresh, sessionExpired: false })
        }
      } catch (error) {
        if ((error as { status?: number })?.status === 401) {
          set({ quota: null, sessionExpired: true })
          void get().refreshStatus()
          return true
        }
        // 网络抖动时退回上次读到的额度，若已满 100% 仍继续拦截。
      }

      if (!latestQuota) return true
      const current = get()
      if (!isUsingStarProvider(current.status, options?.providerId)) return true
      const promptData = buildQuotaPromptFromState(current.status, latestQuota, current.catalog, {
        modelId: options?.modelId,
        blockingSend: true,
      })
      if (!promptData) return true

      if (promptData.canUseCredits && promptData.rememberKey && readAutoConfirmKey() === promptData.rememberKey) {
        await starApi.confirmCredits().catch(() => undefined)
        return true
      }

      if (get().quotaPrompt) return false
      return await new Promise<boolean>((resolve) => {
        let settled = false
        const finish = (allow: boolean) => {
          if (settled) return
          settled = true
          resolve(allow)
        }
        set({
          quotaPrompt: {
            ...promptData,
            resolve: finish,
          },
        })
      })
    } finally {
      quotaCheckInFlight = false
    }
  },
  openQuotaConfirmFromError: async (serverMessage, modelId) => {
    const current = get()
    if (!current.status?.signedIn || current.quotaPrompt) return
    let latestQuota = current.quota
    try {
      const fresh = await starApi.quota()
      if (fresh) {
        latestQuota = fresh
        set({ quota: fresh, sessionExpired: false })
      }
    } catch {
      // Keep cached quota.
    }
    const snapshot = get()
    if (!snapshot.status?.signedIn || snapshot.quotaPrompt) return
    const promptData = latestQuota
      ? buildQuotaPromptFromState(snapshot.status, latestQuota, snapshot.catalog, {
          modelId,
          blockingSend: false,
          serverMessage,
        })
      : null
    const credits = latestQuota?.credits !== null && latestQuota?.credits !== undefined && Number.isFinite(latestQuota.credits)
      ? Math.max(0, latestQuota.credits)
      : 0
    const { consumeUnits, estimatedCredits } = resolveStarModelPricing(
      snapshot.catalog,
      modelId ?? snapshot.status.provider?.mainModel,
    )
    set({
      quotaPrompt: promptData ?? {
        periodLabel: '今日',
        used: 0,
        quota: 0,
        remaining: 0,
        consumeUnits,
        estimatedCredits,
        credits,
        canUseCredits: credits >= estimatedCredits,
        serverMessage,
        blockingSend: false,
        rememberKey: null,
      },
    })
  },
  resolveQuotaConfirm: async (allow, options) => {
    const prompt = get().quotaPrompt
    if (!prompt) return
    if (allow && prompt.canUseCredits) {
      if (options?.rememberToday && prompt.rememberKey) {
        writeAutoConfirmKey(prompt.rememberKey)
      }
      await starApi.confirmCredits().catch(() => undefined)
    }
    const nextUpgrade = options?.openUpgrade
    set({
      quotaPrompt: null,
      ...(nextUpgrade ? { upgradeOpen: nextUpgrade } : {}),
    })
    prompt.resolve?.(Boolean(allow && prompt.canUseCredits))
  },
  openStarPlugins: () => {
    set({ pendingStarSection: true })
    useTabStore.getState().openTab(MARKET_TAB_ID, '插件', 'market')
  },
  consumeStarSection: () => {
    const pending = get().pendingStarSection
    if (pending) set({ pendingStarSection: false })
    return pending
  },

  signedIn: (status) => {
    set({ status, loginOpen: false, sessionExpired: false })
    void get().refreshQuota()
    void get().loadCatalog()
  },

  logout: async () => {
    const pending = get().quotaPrompt
    const status = await starApi.logout()
    writeAutoConfirmKey(null)
    set({ status, quota: null, sessionExpired: false, quotaPrompt: null })
    pending?.resolve?.(false)
  },
}))

// Errors shown in STAR's UI leave the service's own address out.
setStarServiceAddressSource(() => useStarStore.getState().status?.baseUrl)

// Every status answer carries the console's product name (STAR from an older server).
useStarStore.subscribe((state, previous) => {
  if (state.status && state.status !== previous.status) useStarBrandStore.getState().setName(state.status.brandName)
})

/** Credits display: `--` while unknown. */
export function formatStarCredits(value: number | null | undefined): string {
  if (value === null || value === undefined) return '--'
  const rounded = Math.round(value * 100) / 100
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

export function starUserName(status: StarStatus | null): string {
  const user = status?.user
  return user?.nickname || user?.phone || user?.email || `${getStarBrandName()} 用户`
}

export function isStarTaskActive(task: StarMediaTask): boolean {
  return task.status !== 'succeeded' && task.status !== 'failed'
}

export function shouldCheckStarQuotaBeforeSend(options?: {
  providerId?: string | null
}): boolean {
  return isUsingStarProvider(useStarStore.getState().status, options?.providerId)
}

export function confirmStarQuotaBeforeSend(options?: {
  modelId?: string | null
  providerId?: string | null
}): Promise<boolean> {
  return useStarStore.getState().confirmQuotaBeforeSend(options)
}
