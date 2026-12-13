import { useCallback, useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { Check, Copy, Crown, Fuel, Gift, Loader2 } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { TextArea } from '../ui/TextArea'
import { getDesktopHost } from '../../lib/desktopHost'
import { copyTextToClipboard } from '../../lib/clipboard'
import { useUIStore } from '../../stores/uiStore'
import { useProviderStore } from '../../stores/providerStore'
import { formatStarCredits, useStarStore } from '../../stores/starStore'
import { getStarBrandName, useStarBrand } from '../../stores/starBrandStore'
import { starApi, starErrorText, type StarPlan, type StarStatus } from '../../api/star'
import { ApiError } from '../../api/client'
import { Badge } from '../ui/Badge'
import { StarLoginScreen } from './StarLoginScreen'
import { openStarPage } from './starPages'
import { starInviteLink } from './starWeb'

function toast(type: 'success' | 'error' | 'info' | 'warning', message: string) {
  useUIStore.getState().addToast({ type, message })
}

/** Pill choices in the theme's selected-option colors (the model picker uses the same pair). */
const STAR_CHIP_ON = 'border-[var(--color-model-option-selected-border)] bg-[var(--color-model-option-selected-bg)] font-medium text-[var(--color-on-brand-soft)]'
const STAR_CHIP_OFF = 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:border-[var(--color-border-strong)] hover:text-[var(--color-text-primary)]'

/** Mounts the STAR dialogs that any part of the shell can open through the store. */
export function StarDialogs() {
  const loginOpen = useStarStore(s => s.loginOpen)
  const upgradeOpen = useStarStore(s => s.upgradeOpen)
  const feedbackOpen = useStarStore(s => s.feedbackOpen)
  const checkinOpen = useStarStore(s => s.checkinOpen)
  const inviteOpen = useStarStore(s => s.inviteOpen)
  const quotaPrompt = useStarStore(s => s.quotaPrompt)
  return (
    <>
      {loginOpen && <StarLoginDialog />}
      {upgradeOpen && <StarUpgradeDialog initial={upgradeOpen} />}
      {feedbackOpen && <StarFeedbackDialog />}
      {checkinOpen && <StarCheckinDialog />}
      {inviteOpen && <StarInviteDialog />}
      {quotaPrompt && <StarQuotaConfirmDialog />}
    </>
  )
}

/** 一周 7 格里已经签到的格数：今天签过就含今天；满 7 天后下一轮从头数。 */
export function checkinWeekDone(streak: number, checkedToday: boolean): number {
  const days = Math.max(0, Math.round(streak) || 0)
  if (checkedToday) return days > 0 ? ((days - 1) % 7) + 1 : 0
  return days % 7
}

/** 领取被拒是因为今天已经领过（后端回 409 `already_checked_in`「今天已经签到过了」）。 */
function isAlreadyCheckedIn(error: unknown): boolean {
  return (error instanceof ApiError && error.status === 409) || starErrorText(error).includes('已经签到')
}

/**
 * 领完（或被告知今天已领过）就把面板切到「今日已签到」，不等额度刷新回来。
 * 领取结果（CheckinClaimResult）带着新的连签天数和明天的奖励；被拒时没有，只改已签到。
 */
function markCheckedInToday(result?: unknown) {
  const record = result && typeof result === 'object' ? result as Record<string, unknown> : {}
  const streak = Math.round(Number(record.streak))
  const nextTokens = Math.round(Number(record.nextTokens))
  useStarStore.setState((state) => {
    if (!state.quota) return {}
    const previous = state.quota.checkin
    return {
      quota: {
        ...state.quota,
        checkin: {
          enabled: previous?.enabled ?? true,
          checked: true,
          times: streak > 0 ? streak : Math.max(1, previous?.times ?? 0),
          credits: Number.isFinite(nextTokens) && nextTokens >= 0 ? nextTokens : previous?.credits ?? 0,
        },
      },
    }
  })
}

/** 签到面板：今天签没签、连签天数、本周进度、今天（或明天）能领的积分和签到按钮。 */
function StarCheckinDialog() {
  const brand = useStarBrand()
  const checkin = useStarStore(s => s.quota?.checkin)
  const close = () => useStarStore.getState().closeCheckin()
  const [busy, setBusy] = useState(false)
  // 打开时刷新一次额度（签到状态跟着它回来）；刷完还是没有，就不再显示「读取中」。
  const [statusTried, setStatusTried] = useState(false)
  useEffect(() => {
    let alive = true
    void useStarStore.getState().refreshQuota().finally(() => { if (alive) setStatusTried(true) })
    return () => { alive = false }
  }, [])
  const checked = checkin?.checked === true
  const disabledByOperator = checkin?.enabled === false
  const streak = checkin?.times ?? 0
  const next = checkin?.credits ?? 0
  const done = checkinWeekDone(streak, checked)
  const loading = !checkin && !statusTried
  const hint = disabledByOperator
    ? '签到功能暂未开启'
    : loading
      ? '签到状态读取中…'
      : !checkin
        ? '签到状态暂时读不到，可以直接签到'
        : checked
          ? (next ? `今日已签到，明天签到可领 ${next} 积分` : '今日已签到，明天再来')
          : (next ? `今天签到可领 ${next} 积分` : '今天还没签到')

  const claim = async () => {
    setBusy(true)
    try {
      const result = await starApi.checkin()
      markCheckedInToday(result)
      const tokens = Number((result as { tokens?: unknown } | null)?.tokens) || next
      toast('success', tokens ? `签到成功，${tokens} 积分已到账` : '签到成功，积分已到账')
    } catch (error) {
      if (isAlreadyCheckedIn(error)) markCheckedInToday()
      toast('info', starErrorText(error))
    } finally {
      setBusy(false)
      void useStarStore.getState().refreshQuota()
    }
  }

  return (
    <Modal open onClose={close} title={`${brand.name} 加油站`} width={440} typography="interface">
      <div data-testid="star-checkin-dialog" className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-brand-soft)] text-[var(--color-text-accent)]">
            <Fuel size={22} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div data-testid="star-checkin-streak" className="text-[22px] font-semibold leading-tight text-[var(--color-text-primary)]">
                已连签 <span className="tabular-nums">{streak}</span> 天
              </div>
              {checked ? (
                <Badge tone="success" size="sm" data-testid="star-checkin-state" icon={<Check size={12} strokeWidth={2} aria-hidden="true" />}>
                  今日已签到
                </Badge>
              ) : checkin && !disabledByOperator ? (
                <Badge tone="neutral" size="sm" data-testid="star-checkin-state">今日未签到</Badge>
              ) : null}
            </div>
            <div className="mt-0.5 text-[12px] text-[var(--color-text-tertiary)]">{hint}</div>
          </div>
        </div>

        <ol aria-label="本周签到" className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: 7 }, (_, index) => {
            const isDone = index < done
            const isToday = Boolean(checkin) && !checked && !disabledByOperator && index === done
            return (
              <li
                key={index}
                data-testid="star-checkin-day"
                data-done={isDone || undefined}
                data-today={isToday || undefined}
                className={`flex flex-col items-center gap-1 rounded-[var(--radius-md)] border py-2 text-[11px] ${
                  isDone
                    ? 'border-transparent bg-[var(--color-brand-soft)] text-[var(--color-text-accent)]'
                    : isToday
                      ? 'border-[var(--color-brand)] text-[var(--color-text-primary)]'
                      : 'border-[var(--color-border)] text-[var(--color-text-tertiary)]'
                }`}
              >
                <span className="flex h-4 items-center justify-center">
                  {isDone
                    ? <Check size={14} strokeWidth={2} aria-hidden="true" />
                    : <Gift size={13} strokeWidth={1.75} aria-hidden="true" />}
                </span>
                <span>第 {index + 1} 天</span>
              </li>
            )
          })}
        </ol>

        <Button
          size="md"
          block
          loading={busy}
          disabled={busy || checked || disabledByOperator || loading}
          icon={checked ? <Check size={15} strokeWidth={2} aria-hidden="true" /> : undefined}
          onClick={() => void claim()}
        >
          {checked ? '今日已签到' : '立即签到'}
        </Button>
        <p className="text-[12px] leading-5 text-[var(--color-text-tertiary)]">
          每天签到一次，连续签到奖励逐日递增；中断一天后从第 1 天重新计算。到账的积分可在账户菜单里看到。
        </p>
      </div>
    </Modal>
  )
}

/** 邀请面板：邀请链接和邀请码都摆在面上、一键复制，下面是奖励规则和邀请战绩。 */
function StarInviteDialog() {
  const brand = useStarBrand()
  const statusCode = useStarStore(s => s.status?.user?.inviteCode ?? null)
  const close = () => useStarStore.getState().closeInvite()
  const [invite, setInvite] = useState<Record<string, unknown> | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [copied, setCopied] = useState<'link' | 'code' | 'text' | null>(null)
  useEffect(() => {
    let alive = true
    starApi.distribution()
      .then((data) => { if (alive) setInvite(data.invite) })
      .catch(() => undefined)
      .finally(() => { if (alive) setLoaded(true) })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])

  const code = String(invite?.inviteCode || statusCode || '')
  const link = code ? starInviteLink(code) : ''
  const reward = Number(invite?.rewardCredits) || 0
  // 运营在后台关掉了邀请奖励（/growth/invite 的 enabled=false）：链接照样能用，但不许诺积分。
  const rewardsOff = invite?.enabled === false
  const message = code
    ? (rewardsOff
        ? `我在用 ${brand.name}，邀请你一起用：${link}（邀请码 ${code}）`
        : `我在用 ${brand.name}，用我的邀请链接注册可获得积分奖励：${link}（邀请码 ${code}）`)
    : ''
  const copy = async (kind: 'link' | 'code' | 'text', value: string) => {
    if (await copyTextToClipboard(value)) {
      setCopied(kind)
      return
    }
    // 剪贴板不可用：把内容直接给用户看，手动复制。
    toast('info', value)
  }
  const copyIcon = (kind: 'link' | 'code' | 'text') => copied === kind
    ? <Check size={14} strokeWidth={2} aria-hidden="true" />
    : <Copy size={14} strokeWidth={1.75} aria-hidden="true" />

  return (
    <Modal open onClose={close} title="邀请好友" width={520} typography="interface">
      <div data-testid="star-invite-dialog" className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-brand-soft)] text-[var(--color-text-accent)]">
            <Gift size={18} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <p data-testid="star-invite-rule" className="text-[13px] leading-6 text-[var(--color-text-secondary)]">
            {rewardsOff
              ? '把邀请链接发给好友：好友通过链接注册，或注册时填写你的邀请码。邀请奖励暂未开启。'
              : <>把邀请链接发给好友：好友通过链接注册，或注册时填写你的邀请码{reward ? `，你可获得 ${reward} 积分` : '，你可获得积分奖励'}{Number(invite?.maxRewards) ? `（最多奖励 ${Number(invite?.maxRewards)} 次）` : ''}。</>}
          </p>
        </div>

        {code ? (
          <>
            <div className="flex items-end gap-2">
              <Input
                data-testid="star-invite-link"
                label="邀请链接"
                readOnly
                value={link}
                size="md"
                onFocus={(event) => event.currentTarget.select()}
                containerClassName="min-w-0 flex-1"
                className="font-mono text-[12px]"
              />
              <Button size="base" icon={copyIcon('link')} onClick={() => void copy('link', link)}>
                {copied === 'link' ? '已复制' : '复制链接'}
              </Button>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-strong)] px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-[12px] text-[var(--color-text-tertiary)]">我的邀请码</div>
                <div data-testid="star-invite-code" className="font-mono text-[18px] text-[var(--color-text-primary)]">{code}</div>
              </div>
              <Button size="sm" variant="ghost" icon={copyIcon('code')} onClick={() => void copy('code', code)}>
                {copied === 'code' ? '已复制' : '复制邀请码'}
              </Button>
            </div>
            <Button size="md" variant="secondary" block icon={copyIcon('text')} onClick={() => void copy('text', message)}>
              {copied === 'text' ? '邀请文案已复制' : '复制邀请文案'}
            </Button>
          </>
        ) : (
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-6 text-center text-[13px] text-[var(--color-text-tertiary)]">
            {loaded ? '邀请功能暂未开启' : '加载中…'}
          </div>
        )}

        {invite ? (
          <div className="flex items-center justify-between gap-3 text-[12px] text-[var(--color-text-tertiary)]">
            <span>已邀请 {Number(invite.invitedCount) || 0} 人 · 已获奖励 {Number(invite.inviteRewardCount) || 0} 次</span>
            <Button size="sm" variant="link" onClick={() => { close(); openStarPage('distribution') }}>
              查看邀请记录
            </Button>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}

/** The sign-in, opened through the store: a full-window screen (StarLoginScreen.tsx). */
function StarLoginDialog() {
  const status = useStarStore(s => s.status)
  const close = useStarStore(s => s.closeLogin)
  const signedIn = useCallback((next: StarStatus, activate: boolean) => {
    useStarStore.getState().signedIn(next)
    if (activate) void useProviderStore.getState().fetchProviders?.()
    toast('success', `已登录 ${getStarBrandName()}：${next.user?.nickname || next.user?.phone || next.user?.email || ''}`)
  }, [])
  return <StarLoginScreen status={status} onClose={close} onSignedIn={signedIn} />
}

type Cycle = 'monthly' | 'yearly' | 'lifetime' | 'daily'
const CYCLE_LABEL: Record<Cycle, string> = { monthly: '月付', yearly: '年付', lifetime: '永久', daily: '日付' }
const PRICE_KEY: Record<Cycle, string> = { monthly: 'monthlyPrice', yearly: 'yearlyPrice', lifetime: 'lifetimePrice', daily: 'dailyPrice' }
const ORIGINAL_KEY: Partial<Record<Cycle, string>> = { monthly: 'monthlyOriginalPrice', yearly: 'yearlyOriginalPrice', lifetime: 'originalPrice' }

function money(value: unknown): number {
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : 0
}

function yuan(amount: number): string {
  return `¥${Number.isInteger(amount) ? amount : amount.toFixed(2)}`
}

function StarUpgradeDialog({ initial }: { initial: 'plan' | 'credits' }) {
  const brand = useStarBrand()
  const close = useStarStore(s => s.closeUpgrade)
  const [tab, setTab] = useState<'plan' | 'credits'>(initial)
  const [cycle, setCycle] = useState<Cycle>('monthly')
  const [payType, setPayType] = useState<'alipay' | 'wxpay'>('alipay')
  const [plans, setPlans] = useState<StarPlan[] | null>(null)
  const [packs, setPacks] = useState<StarPlan[]>([])
  const [methods, setMethods] = useState({ alipay: true, wxpay: true })
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [paying, setPaying] = useState(false)
  /** The order being paid: its link as a QR code to scan, so no payment address is shown. */
  const [payment, setPayment] = useState<{ url: string; qr: string; payType: 'alipay' | 'wxpay'; name: string } | null>(null)
  const [audience, setAudience] = useState<'personal' | 'team'>('personal')
  const [seats, setSeats] = useState(3)

  useEffect(() => {
    let alive = true
    starApi.plans().then((data) => {
      if (!alive) return
      setPlans(data.plans.filter(plan => plan.enabled !== false))
      setPacks(data.creditPacks)
      const m = data.paymentMethods as Record<string, unknown>
      setMethods({ alipay: m.alipay !== false, wxpay: m.wxpay !== false })
      if (m.alipay === false && m.wxpay !== false) setPayType('wxpay')
    }).catch((err) => {
      if (alive) {
        setPlans([])
        setError(starErrorText(err))
      }
    })
    return () => { alive = false }
  }, [])

  const hasTeam = (plans ?? []).some(plan => plan.audience === 'team')
  // Team plans are priced per seat; the order's quantity is the seat count.
  const shown = useMemo(() => (plans ?? []).filter(plan => (plan.audience === 'team' ? 'team' : 'personal') === (hasTeam ? audience : 'personal')), [plans, audience, hasTeam])
  const team = hasTeam && audience === 'team'
  const cycles = useMemo(() => (['monthly', 'yearly', 'lifetime', 'daily'] as Cycle[]).filter(item => shown.some(plan => money(plan[PRICE_KEY[item]]) > 0)), [shown])
  useEffect(() => {
    if (cycles.length && !cycles.includes(cycle)) setCycle(cycles[0]!)
  }, [cycle, cycles])

  const buy = async (kind: 'plan' | 'credits', id: string) => {
    setBusyId(id)
    setError(null)
    try {
      const order = await starApi.order({ kind, id, billingCycle: cycle, payType, ...(kind === 'plan' && team ? { quantity: seats } : {}) })
      if (!order.payUrl) throw new Error('没有拿到支付链接，请稍后重试')
      // Paid by scanning, in the dialog: a WeChat Pay link cannot open in a
      // browser at all, and a page there would show the payment address.
      const qr = await QRCode.toDataURL(order.payUrl, { margin: 1, width: 240 })
      const item = [...(plans ?? []), ...packs].find(entry => String(entry.id ?? '') === id)
      setPayment({ url: order.payUrl, qr, payType, name: String(item?.name ?? (kind === 'plan' ? '会员套餐' : '积分包')) })
      setPaying(true)
    } catch (err) {
      setError(starErrorText(err))
    } finally {
      setBusyId(null)
    }
  }

  const paid = async () => {
    await useStarStore.getState().refreshQuota()
    toast('success', '账户信息已刷新')
    close()
  }

  return (
    <Modal open onClose={close} title={`${brand.name} 会员与积分`} width={980} typography="interface">
      <div className="flex flex-col gap-4" data-testid="star-upgrade-dialog">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-[var(--radius-md)] bg-[var(--color-surface-container)] p-1 text-[13px]">
            {(['plan', 'credits'] as const).map(item => (
              <button key={item} type="button" onClick={() => setTab(item)} className={`h-7 rounded-[var(--radius-sm)] px-4 transition-colors ${tab === item ? 'bg-[var(--color-surface-container-lowest)] font-medium text-[var(--color-text-primary)] shadow-sm' : 'text-[var(--color-text-tertiary)]'}`}>
                {item === 'plan' ? '会员套餐' : '积分包'}
              </button>
            ))}
          </div>
          {tab === 'plan' && hasTeam ? (
            <div className="flex gap-1 rounded-[var(--radius-md)] bg-[var(--color-surface-container)] p-1 text-[12px]">
              {(['personal', 'team'] as const).map(item => (
                <button key={item} type="button" onClick={() => setAudience(item)} className={`h-6 rounded-[var(--radius-sm)] px-3 transition-colors ${audience === item ? 'bg-[var(--color-surface-container-lowest)] font-medium text-[var(--color-text-primary)] shadow-sm' : 'text-[var(--color-text-tertiary)]'}`}>
                  {item === 'personal' ? '个人版' : '团队版'}
                </button>
              ))}
            </div>
          ) : null}
          {tab === 'plan' && cycles.length > 1 ? (
            <div className="flex gap-1 text-[12px]">
              {cycles.map(item => (
                <button key={item} type="button" onClick={() => setCycle(item)} className={`h-7 rounded-full border px-3 ${cycle === item ? STAR_CHIP_ON : STAR_CHIP_OFF}`}>{CYCLE_LABEL[item]}</button>
              ))}
            </div>
          ) : null}
          <div className="ml-auto flex gap-1 text-[12px]">
            {methods.alipay ? <button type="button" onClick={() => setPayType('alipay')} className={`h-7 rounded-full border px-3 ${payType === 'alipay' ? STAR_CHIP_ON : STAR_CHIP_OFF}`}>支付宝</button> : null}
            {methods.wxpay ? <button type="button" onClick={() => setPayType('wxpay')} className={`h-7 rounded-full border px-3 ${payType === 'wxpay' ? STAR_CHIP_ON : STAR_CHIP_OFF}`}>微信支付</button> : null}
          </div>
        </div>
        {tab === 'plan' && team ? (
          <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2 text-[12px] text-[var(--color-text-secondary)]">
            <span>席位数</span>
            <div className="flex items-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-border)]">
              <button type="button" aria-label="减少席位" disabled={seats <= 1} onClick={() => setSeats(value => Math.max(1, value - 1))} className="h-7 w-7 text-[14px] disabled:opacity-40">-</button>
              <input aria-label="席位数" value={seats} inputMode="numeric" onChange={event => { const value = Number(event.target.value.replace(/\D/g, '')); setSeats(Math.max(1, Math.min(200, value || 1))) }} className="h-7 w-12 border-x border-[var(--color-border)] bg-transparent text-center tabular-nums outline-none" />
              <button type="button" aria-label="增加席位" disabled={seats >= 200} onClick={() => setSeats(value => Math.min(200, value + 1))} className="h-7 w-7 text-[14px] disabled:opacity-40">+</button>
            </div>
            <span className="text-[var(--color-text-tertiary)]">按席位计价，每个席位一份额度；成员管理在网页端团队空间</span>
          </div>
        ) : null}
        {payment ? (
          <div data-testid="star-payment-qr" className="flex flex-col items-center gap-3 py-2">
            <img src={payment.qr} alt={`${payment.payType === 'wxpay' ? '微信' : '支付宝'}支付二维码`} className="h-[240px] w-[240px] rounded-[var(--radius-md)] border border-[var(--color-border)]" />
            <div className="text-[14px] font-medium text-[var(--color-text-primary)]">请用{payment.payType === 'wxpay' ? '微信' : '支付宝'}扫码支付</div>
            <div className="text-[12px] text-[var(--color-text-tertiary)]">{payment.name} · 支付完成后点下方按钮刷新账户</div>
            <div className="flex gap-2">
              {/^https?:\/\//i.test(payment.url) ? (
                <Button variant="ghost" size="sm" onClick={() => void getDesktopHost().shell.open(payment.url).catch(() => toast('error', '无法打开浏览器，请扫码支付'))}>在浏览器中支付</Button>
              ) : null}
              <Button variant="ghost" size="sm" onClick={() => setPayment(null)}>返回重新选择</Button>
            </div>
          </div>
        ) : plans === null ? (
          <div className="flex h-40 items-center justify-center text-[13px] text-[var(--color-text-tertiary)]"><Loader2 size={16} className="mr-2 animate-spin" />加载中…</div>
        ) : tab === 'plan' ? (
          // 套餐铺成一排（Go / Pro / Max / Ultra 并列对比）；窗口太窄时回落两列。
          <div
            data-testid="star-plan-grid"
            className="star-plan-grid grid grid-cols-2 gap-3 md:grid-cols-[repeat(var(--plan-cols),minmax(0,1fr))]"
            style={{ '--plan-cols': Math.max(1, Math.min(5, shown.filter(plan => money(plan[PRICE_KEY[cycle]]) > 0).length)) } as React.CSSProperties}
          >
            {shown.filter(plan => money(plan[PRICE_KEY[cycle]]) > 0).map((plan) => {
              const id = String(plan.id ?? '')
              const price = money(plan[PRICE_KEY[cycle]])
              const original = money(ORIGINAL_KEY[cycle] ? plan[ORIGINAL_KEY[cycle]!] : 0)
              const tags = ((plan.features as { tags?: string[] } | null)?.tags ?? []).slice(0, 5)
              // 只有一种对话额度：只写「高级模型」一行，老套餐没填高级次数时用普通次数。
              const dailyChats = [plan.premiumModelQuota, plan.normalModelQuota].find((value): value is number => typeof value === 'number')
              return (
                <div key={id} className={`flex flex-col gap-2 rounded-[var(--radius-lg)] border p-4 ${plan.isRecommended ? 'border-[var(--color-model-option-selected-border)] bg-[var(--color-model-option-selected-bg)]' : 'border-[var(--color-border)]'}`}>
                  <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--color-text-primary)]">
                    {plan.isRecommended ? <Crown size={14} className="text-[var(--color-warning)]" aria-hidden="true" /> : null}
                    {String(plan.name ?? '套餐')}
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-[22px] font-semibold text-[var(--color-text-primary)]">{yuan(price)}</span>
                    {original > price ? <span className="text-[12px] text-[var(--color-text-tertiary)] line-through">{yuan(original)}</span> : null}
                    <span className="text-[12px] text-[var(--color-text-tertiary)]">{team ? '/席位' : ''}/{CYCLE_LABEL[cycle]}</span>
                  </div>
                  {team ? <div className="text-[12px] text-[var(--color-text-secondary)]">合计 {yuan(+(price * seats).toFixed(2))}（{seats} 席位）</div> : null}
                  {plan.description ? <p className="text-[12px] leading-5 text-[var(--color-text-tertiary)]">{String(plan.description)}</p> : null}
                  <ul className="flex flex-col gap-1 text-[12px] text-[var(--color-text-secondary)]">
                    {dailyChats !== undefined ? <li>· 高级模型 {dailyChats} 次/天</li> : null}
                    {typeof plan.giftCredits === 'number' && plan.giftCredits > 0 ? <li>· 赠送 {plan.giftCredits} 积分</li> : null}
                    {tags.map(tag => <li key={tag}>· {tag}</li>)}
                  </ul>
                  <Button className="mt-auto" size="md" block loading={busyId === id} disabled={busyId !== null} onClick={() => void buy('plan', id)}>立即开通</Button>
                </div>
              )
            })}
            {!shown.some(plan => money(plan[PRICE_KEY[cycle]]) > 0) ? <div className="col-span-full py-10 text-center text-[13px] text-[var(--color-text-tertiary)]">暂无可购买的套餐</div> : null}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {packs.map((pack) => {
              const id = String(pack.id ?? '')
              return (
                <div key={id} className="flex flex-col gap-1.5 rounded-[var(--radius-lg)] border border-[var(--color-border)] p-3.5">
                  <span className="text-[13px] font-semibold text-[var(--color-text-primary)]">{String(pack.name ?? `${money(pack.credits)} 积分`)}</span>
                  <span className="text-[12px] text-[var(--color-text-tertiary)]">{money(pack.credits)} 积分</span>
                  <span className="text-[18px] font-semibold text-[var(--color-text-primary)]">{yuan(money(pack.price))}</span>
                  <Button size="sm" block loading={busyId === id} disabled={busyId !== null} onClick={() => void buy('credits', id)}>购买</Button>
                </div>
              )
            })}
            {!packs.length ? <div className="col-span-full py-10 text-center text-[13px] text-[var(--color-text-tertiary)]">暂无积分包</div> : null}
          </div>
        )}
        {error ? <div className="text-[12px] text-[var(--color-error)]">{error}</div> : null}
        {paying ? <Button variant="secondary" size="md" block onClick={() => void paid()}>我已完成支付，刷新账户</Button> : null}
      </div>
    </Modal>
  )
}

function StarFeedbackDialog() {
  const close = useStarStore(s => s.closeFeedback)
  const [category, setCategory] = useState<'bug' | 'feature' | 'other'>('bug')
  const [message, setMessage] = useState('')
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    if (!message.trim()) {
      setError('请填写反馈内容')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await starApi.feedback({ category, message: message.trim(), contact: contact.trim() })
      toast('success', '感谢反馈，我们会尽快处理')
      close()
    } catch (err) {
      setError(starErrorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={close} title="意见反馈" width={480} typography="interface">
      <div className="flex flex-col gap-3">
        <div className="flex gap-2 text-[12px]">
          {([['bug', '问题反馈'], ['feature', '功能建议'], ['other', '其他']] as const).map(([value, label]) => (
            <button key={value} type="button" onClick={() => setCategory(value)} className={`h-7 rounded-full border px-3 ${category === value ? STAR_CHIP_ON : STAR_CHIP_OFF}`}>{label}</button>
          ))}
        </div>
        <TextArea label="反馈内容" value={message} onChange={event => setMessage(event.target.value)} rows={6} placeholder="请描述遇到的问题或建议，越具体越好" />
        <Input label="联系方式（可选）" value={contact} onChange={event => setContact(event.target.value)} placeholder="手机号 / 邮箱 / 微信" size="md" />
        {error ? <div className="text-[12px] text-[var(--color-error)]">{error}</div> : null}
        <Button size="md" block loading={busy} onClick={() => void submit()}>提交</Button>
      </div>
    </Modal>
  )
}

/** 套餐对话次数用满 100%（或剩余次数不足当前模型消耗）时的拦截确认弹窗。 */
function StarQuotaConfirmDialog() {
  const prompt = useStarStore(s => s.quotaPrompt)
  const resolveQuotaConfirm = useStarStore(s => s.resolveQuotaConfirm)
  const [rememberToday, setRememberToday] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!prompt) return null

  const shortOfUnits = prompt.quota > 0 && prompt.remaining > 0 && prompt.consumeUnits > 1
  const title = shortOfUnits ? `${prompt.periodLabel}剩余次数不足` : `${prompt.periodLabel}对话次数已用完`
  const usageSummary = prompt.quota > 0
    ? shortOfUnits
      ? `剩余 ${prompt.remaining}/${prompt.quota} 次（当前模型每次消耗 ${prompt.consumeUnits} 次）`
      : `已用 100%（${prompt.used}/${prompt.quota}）`
    : '套餐次数已用完'

  const description = prompt.canUseCredits
    ? shortOfUnits
      ? `当前模型每次消耗 ${prompt.consumeUnits} 次，${prompt.periodLabel}仅剩 ${prompt.remaining} 次。继续对话将消耗账户积分（本次约 ${prompt.estimatedCredits} 积分），也可以升级套餐获取更多次数。`
      : `${prompt.periodLabel}套餐对话次数已用满 100%。继续对话将消耗账户积分（本次约 ${prompt.estimatedCredits} 积分），您也可以升级套餐获得更多次数。`
    : `${prompt.periodLabel}套餐对话次数已用完，且当前积分不足（本次需要 ${prompt.estimatedCredits} 积分，当前余额 ${formatStarCredits(prompt.credits)} 积分）。请升级套餐或购买积分后继续。`

  const cancel = () => {
    if (busy) return
    void resolveQuotaConfirm(false)
  }

  const chooseUpgrade = (kind: 'plan' | 'credits') => {
    if (busy) return
    void resolveQuotaConfirm(false, { openUpgrade: kind })
  }

  const continueWithCredits = async () => {
    if (busy || !prompt.canUseCredits) return
    setBusy(true)
    try {
      await resolveQuotaConfirm(true, { rememberToday })
      if (!prompt.blockingSend) {
        toast('info', '已确认使用积分继续对话，请重新发送消息')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={cancel} title={title} width={440} typography="interface">
      <div data-testid="star-quota-confirm-dialog" className="flex flex-col gap-3.5">
        <p className="text-[13px] leading-5 text-[var(--color-text-secondary)]">
          {description}
        </p>

        <div className="flex flex-col gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-container)] px-3 py-2.5 text-[12px]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--color-text-tertiary)]">高级模型次数</span>
            <span className="tabular-nums font-medium text-[var(--color-text-primary)]">{usageSummary}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--color-text-tertiary)]">当前积分余额</span>
            <span className="tabular-nums font-medium text-[var(--color-text-primary)]">{formatStarCredits(prompt.credits)} 积分</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--color-text-tertiary)]">本次预计消耗</span>
            <span className="tabular-nums font-medium text-[var(--color-text-primary)]">{prompt.estimatedCredits} 积分</span>
          </div>
        </div>

        {prompt.canUseCredits && prompt.rememberKey ? (
          <label className="flex cursor-pointer select-none items-center gap-2 text-[12px] text-[var(--color-text-secondary)]">
            <input
              type="checkbox"
              checked={rememberToday}
              disabled={busy}
              onChange={(event) => setRememberToday(event.target.checked)}
              className="h-3.5 w-3.5 accent-[var(--color-brand)]"
            />
            <span>{prompt.periodLabel}内不再提示，直接使用积分继续对话</span>
          </label>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" disabled={busy} onClick={cancel}>取消</Button>
          {prompt.canUseCredits ? (
            <>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => chooseUpgrade('plan')}>升级套餐</Button>
              <Button variant="primary" size="sm" loading={busy} onClick={() => void continueWithCredits()}>使用积分继续</Button>
            </>
          ) : (
            <>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => chooseUpgrade('credits')}>购买积分</Button>
              <Button variant="primary" size="sm" disabled={busy} onClick={() => chooseUpgrade('plan')}>升级套餐</Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}
