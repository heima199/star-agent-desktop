import { ChevronLeft, ChevronRight, CodeXml, Menu, MessageSquare, PanelLeft } from 'lucide-react'
import { useTranslation } from '../../i18n'
import { useStarStore } from '../../stores/starStore'
import { SETTINGS_TAB_ID, useTabStore } from '../../stores/tabStore'
import { useTabHistoryStore } from '../../stores/tabHistoryStore'
import { chooseStarMode } from '../star/StarModeSwitch'

const ICON = 16
const STROKE = 1.75
const BUTTON =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-sidebar-item-hover)] hover:text-[var(--color-text-primary)] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)]'

/**
 * The sidebar's top row, laid out like the Claude desktop app (2026-12): menu,
 * sidebar toggle, back / forward through the tabs the user visited, and the
 * Work / Code switch as two icons. The brand mark and the Work / Code pill it
 * replaces are gone from the sidebar.
 */
export function SidebarTitleBar({ expanded, onToggleSidebar }: { expanded: boolean; onToggleSidebar: () => void }) {
  const t = useTranslation()
  const mode = useStarStore((s) => s.mode)
  const canGoBack = useTabHistoryStore((s) => s.canGoBack)
  const canGoForward = useTabHistoryStore((s) => s.canGoForward)

  const modes = [
    { value: 'work' as const, label: 'Work', Icon: MessageSquare },
    { value: 'code' as const, label: 'Code', Icon: CodeXml },
  ]

  const modeSwitch = (
    <div
      role="radiogroup"
      aria-label={t('sidebar.workMode')}
      data-testid="sidebar-mode-icons"
      className={`flex items-center gap-0.5 rounded-[var(--radius-md)] ${expanded ? 'ml-1' : 'flex-col'}`}
    >
      {modes.map(({ value, label, Icon }) => {
        const active = mode === value
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={() => chooseStarMode(value)}
            className={`flex h-7 w-8 items-center justify-center rounded-[var(--radius-sm)] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)] ${
              active
                ? 'border-[var(--color-border)] bg-[var(--color-sidebar-item-active)] text-[var(--color-text-primary)]'
                : 'border-transparent text-[var(--color-text-secondary)] hover:bg-[var(--color-sidebar-item-hover)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            <Icon size={ICON} strokeWidth={STROKE} aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )

  if (!expanded) {
    return (
      <div data-testid="sidebar-title-bar" className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          data-testid="sidebar-expand-button"
          aria-label={t('sidebar.expand')}
          title={t('sidebar.expand')}
          className={`sidebar-toggle-button sidebar-toggle-button--collapsed ${BUTTON}`}
        >
          <PanelLeft size={ICON} strokeWidth={STROKE} aria-hidden="true" />
        </button>
        {modeSwitch}
      </div>
    )
  }

  return (
    <div data-testid="sidebar-title-bar" className="flex items-center gap-0.5">
      <button
        type="button"
        data-testid="sidebar-menu-button"
        aria-label={t('sidebar.appMenu')}
        title={t('sidebar.appMenu')}
        onClick={() => useTabStore.getState().openTab(SETTINGS_TAB_ID, '设置', 'settings')}
        className={`tab-bar-interactive ${BUTTON}`}
      >
        <Menu size={ICON} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onToggleSidebar}
        data-testid="sidebar-collapse-button"
        aria-label={t('sidebar.collapse')}
        title={t('sidebar.collapse')}
        className={`sidebar-toggle-button sidebar-toggle-button--open ${BUTTON}`}
      >
        <PanelLeft size={ICON} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button
        type="button"
        data-testid="sidebar-history-back"
        aria-label={t('sidebar.historyBack')}
        title={t('sidebar.historyBack')}
        disabled={!canGoBack}
        onClick={() => useTabHistoryStore.getState().back()}
        className={BUTTON}
      >
        <ChevronLeft size={ICON} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button
        type="button"
        data-testid="sidebar-history-forward"
        aria-label={t('sidebar.historyForward')}
        title={t('sidebar.historyForward')}
        disabled={!canGoForward}
        onClick={() => useTabHistoryStore.getState().forward()}
        className={BUTTON}
      >
        <ChevronRight size={ICON} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      {modeSwitch}
    </div>
  )
}
