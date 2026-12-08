import { useRef, useState } from 'react'
import { Check, ChevronDown, Folder, Github, Laptop, MoreHorizontal } from 'lucide-react'
import { useDismissable } from '@/hooks/useDismissable'
import { useTranslation } from '@/i18n'
import { COMPOSER_POPOVER } from '@/components/chat/composerMenuStyles'

const CARD = 'w-full rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]'
const ROW = 'flex h-9 w-full items-center gap-2.5 rounded-[var(--radius-md)] px-3 text-left text-[13px] text-[var(--color-text-primary)] outline-none transition-colors hover:bg-[var(--color-surface-hover)] focus-visible:bg-[var(--color-surface-hover)] disabled:opacity-50'

/** 运行环境：目前只有本电脑。首页卡片和底栏共用这一个菜单。 */
export function EnvironmentMenu({ variant, disabled = false }: { variant: 'card' | 'footer'; disabled?: boolean }) {
  const t = useTranslation()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismissable({ open, refs: [ref], onDismiss: () => setOpen(false) })
  const card = variant === 'card'

  return (
    <div ref={ref} className={card ? 'relative' : 'relative shrink-0'}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid={card ? 'empty-env-card' : 'empty-env-footer'}
        onClick={() => setOpen(value => !value)}
        className={card
          ? `${CARD} flex h-11 items-center gap-1 px-3 text-[13px] text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)]`
          : `flex h-7 items-center gap-1.5 rounded-[var(--radius-sm)] px-2 text-[13px] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)] ${open ? 'bg-[var(--color-surface-hover)]' : ''}`}
      >
        {card ? null : <Laptop size={14} strokeWidth={1.75} aria-hidden="true" />}
        <span>{card ? t('empty.envPicker') : t('empty.envLocal')}</span>
        <ChevronDown size={13} strokeWidth={2} aria-hidden="true" className="text-[var(--color-text-tertiary)]" />
      </button>
      {open ? (
        <div role="menu" className={`absolute left-0 z-[var(--z-dropdown)] w-[220px] ${card ? 'top-full mt-1.5' : 'bottom-full mb-2'} ${COMPOSER_POPOVER}`}>
          <button type="button" role="menuitemradio" aria-checked="true" onClick={() => setOpen(false)} className={ROW}>
            <Laptop size={15} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-[var(--color-text-secondary)]" />
            <span className="flex-1">{t('empty.envLocal')}</span>
            <Check size={14} strokeWidth={2} aria-hidden="true" className="shrink-0 text-[var(--color-brand)]" />
          </button>
        </div>
      ) : null}
    </div>
  )
}

/**
 * 新会话页中部的起步卡片：「连接 GitHub · 修复未通过的检查」「选择工作文件夹」
 * 以及可展开/收起工作场景与提示词的「更多」三行快捷入口。
 */
export function EmptySessionStartCards({ onConnectGithub, onPickFolder, moreOpen = false, onToggleMore, disabled = false }: {
  /** 把 GitHub 检查修复的提示词放进输入框。 */
  onConnectGithub: () => void
  /** 打开选择工作文件夹（桌面端走系统对话框）。 */
  onPickFolder: () => void
  /** 是否已展开下方的「更多」工作场景与提示词。 */
  moreOpen?: boolean
  /** 切换展开/收起「更多」工作场景与提示词。 */
  onToggleMore?: () => void
  disabled?: boolean
}) {
  const t = useTranslation()
  return (
    <div data-testid="empty-start-cards" className="flex w-full max-w-[392px] flex-col gap-2.5 text-left">
      <div className={`${CARD} p-1`}>
        <button type="button" disabled={disabled} onClick={onConnectGithub} className={ROW} data-testid="empty-connect-github">
          <Github size={15} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          <span className="shrink-0">{t('empty.connectGithub')}</span>
          <span className="min-w-0 truncate text-[var(--color-text-tertiary)]">{t('empty.connectGithubHint')}</span>
        </button>
        <button type="button" disabled={disabled} onClick={onPickFolder} className={ROW} data-testid="empty-pick-folder">
          <Folder size={15} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 truncate">{t('empty.pickWorkFolder')}</span>
        </button>
        {onToggleMore ? (
          <button
            type="button"
            disabled={disabled}
            aria-expanded={moreOpen}
            onClick={onToggleMore}
            className={`${ROW} ${moreOpen ? 'bg-[var(--color-surface-hover)]' : ''}`}
            data-testid="empty-more-scenarios"
          >
            <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
            <span className="shrink-0">{t('empty.moreScenarios')}</span>
            <span className="min-w-0 flex-1 truncate text-[var(--color-text-tertiary)]">{t('empty.moreScenariosHint')}</span>
            <ChevronDown
              size={14}
              strokeWidth={1.75}
              aria-hidden="true"
              className={`shrink-0 text-[var(--color-text-tertiary)] transition-transform duration-150 ${moreOpen ? 'rotate-180' : ''}`}
            />
          </button>
        ) : null}
      </div>
    </div>
  )
}
