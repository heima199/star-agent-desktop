import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Check } from 'lucide-react'

import { useDismissable } from '@/hooks/useDismissable'
import { useTranslation } from '../../i18n'
import type { ReasoningEffortLevel } from '../../types/settings'
import { COMPOSER_POPOVER } from '@/components/chat/composerMenuStyles'
import { Switch } from '@/components/ui/Switch'

type Props = {
  open: boolean
  anchorRef: React.RefObject<HTMLElement>
  options: ReasoningEffortLevel[]
  value: ReasoningEffortLevel
  labels: Record<ReasoningEffortLevel, string>
  onChange: (value: ReasoningEffortLevel) => void
  fastMode?: boolean
  onFastModeChange?: (enabled: boolean) => void
  onClose: () => void
  ariaLabel?: string
  /** One line under the levels, e.g. how the provider bills a call. */
  footnote?: string
  /** 标「推荐」的档位：模型自己的默认档。 */
  recommended?: ReasoningEffortLevel
  /** 外部拿到弹层节点（例如父级菜单把它算作「菜单内」，点它不收起）。 */
  containerRef?: React.RefObject<HTMLDivElement>
  /** `above`：在触发器上方右对齐（默认）；`left`：作为子菜单贴在触发行左侧、底边对齐。 */
  placement?: 'above' | 'left'
  /** 档位旁的黄色提示，例如最高档「更多用量」。 */
  warnings?: Partial<Record<ReasoningEffortLevel, string>>
}

type PopoverPosition = {
  bottom: number
  left: number
  width: number
}

const SUBMENU_WIDTH = 380

const POPOVER_WIDTH = 300
const VIEWPORT_MARGIN = 16
const POPOVER_GAP = 8

export function ReasoningEffortPopover({
  open,
  anchorRef,
  options,
  value,
  labels,
  onChange,
  fastMode = false,
  onFastModeChange,
  onClose,
  ariaLabel,
  footnote,
  recommended,
  containerRef,
  placement = 'above',
  warnings,
}: Props) {
  const t = useTranslation()
  // The default used to be a hardcoded Chinese literal, so a caller that left
  // `ariaLabel` off announced the slider in Chinese under every locale.
  const label = ariaLabel ?? t('model.effort')
  const ownPopoverRef = useRef<HTMLDivElement>(null)
  const popoverRef = containerRef ?? ownPopoverRef
  const [position, setPosition] = useState<PopoverPosition | null>(null)
  const selectedIndex = Math.max(0, options.indexOf(value))
  const maxIndex = Math.max(0, options.length - 1)

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null)
      return
    }

    const updatePosition = () => {
      const rect = anchorRef.current?.getBoundingClientRect()
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth
      if (placement === 'left' && rect) {
        // 子菜单：贴在父菜单左侧（父菜单边框外 6px），底边与触发行对齐。
        const menu = anchorRef.current?.closest('[data-testid="model-selector-dropdown"]')?.getBoundingClientRect() ?? rect
        const width = Math.min(SUBMENU_WIDTH, Math.max(160, menu.left - VIEWPORT_MARGIN - 6))
        setPosition({
          bottom: Math.max(VIEWPORT_MARGIN, window.innerHeight - rect.bottom - 6),
          left: Math.max(VIEWPORT_MARGIN, menu.left - 6 - width),
          width,
        })
        return
      }
      const width = Math.min(POPOVER_WIDTH, viewportWidth - VIEWPORT_MARGIN * 2)
      const anchorRight = rect?.right ?? viewportWidth - VIEWPORT_MARGIN
      const anchorTop = rect?.top ?? window.innerHeight / 2
      const left = Math.min(
        Math.max(VIEWPORT_MARGIN, anchorRight - width),
        Math.max(VIEWPORT_MARGIN, viewportWidth - width - VIEWPORT_MARGIN),
      )
      setPosition({
        bottom: Math.max(VIEWPORT_MARGIN, window.innerHeight - anchorTop + POPOVER_GAP),
        left,
        width,
      })
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [anchorRef, open, placement])

  // Escape is deliberately left to the slider's own key handler below, which
  // also returns focus to the anchor; letting the hook handle it too would fire
  // `onClose` twice for one key press.
  useDismissable({
    open,
    refs: [popoverRef],
    triggerRef: anchorRef,
    onDismiss: onClose,
    capture: false,
    closeOnEscape: false,
  })

  if (!open || !position || options.length === 0) return null

  const choose = (nextValue: ReasoningEffortLevel | undefined) => {
    if (nextValue && nextValue !== value) onChange(nextValue)
  }

  const moveBy = (offset: number) => {
    choose(options[Math.min(maxIndex, Math.max(0, selectedIndex + offset))])
  }

  return createPortal(
    <div
      ref={popoverRef}
      data-testid="reasoning-effort-popover"
      className={`fixed z-[var(--z-popover)] ${COMPOSER_POPOVER}`}
      style={{ bottom: position.bottom, left: position.left, width: position.width }}
    >
      {/* Claude 桌面端的样子：顶上一句说明，下面竖排各档位，推荐档带标记，选中档打勾。 */}
      <p data-testid="reasoning-effort-description" className="px-2 pb-1.5 pt-1.5 text-[12px] leading-[1.5] text-[var(--color-text-tertiary)]">
        {t('model.effortDescription')}
      </p>

      {/* 仍是一个 slider：一个 Tab 停靠点，方向键逐档、Home/End 到两端，点哪一档选哪一档。
          各档是它的外观，不是单独的控件。 */}
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={maxIndex}
        aria-valuenow={selectedIndex}
        aria-valuetext={labels[value]}
        className="flex flex-col gap-px rounded-[var(--radius-sm)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)]"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onClose()
            anchorRef.current?.focus()
            return
          }
          // 档位从上往下由低到高：上/左退一档，下/右进一档。
          if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            event.preventDefault()
            moveBy(-1)
          } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            event.preventDefault()
            moveBy(1)
          } else if (event.key === 'Home') {
            event.preventDefault()
            choose(options[0])
          } else if (event.key === 'End') {
            event.preventDefault()
            choose(options[maxIndex])
          }
        }}
      >
        {options.map((option, index) => {
          const selected = index === selectedIndex
          return (
            <span
              key={option}
              data-testid="reasoning-effort-stop"
              data-selected={selected || undefined}
              onClick={() => choose(option)}
              className={`flex h-8 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-2 text-[13px] text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-surface-hover)] ${selected ? 'font-medium' : ''}`}
            >
              <span className="min-w-0 truncate">{labels[option]}</span>
              {warnings?.[option] ? (
                <span data-testid="reasoning-effort-warning" className="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-[var(--color-warning-container)] px-1.5 py-px text-[11px] font-normal text-[var(--color-warning)]">
                  <AlertTriangle size={11} strokeWidth={2} aria-hidden="true" />{warnings[option]}
                </span>
              ) : null}
              {option === recommended ? (
                <span data-testid="reasoning-effort-recommended" className="shrink-0 rounded-full bg-[var(--color-surface-container-high)] px-1.5 py-px text-[11px] font-normal text-[var(--color-text-secondary)]">
                  {t('model.effortRecommended')}
                </span>
              ) : null}
              <span className="flex-1" />
              {selected ? <Check size={14} strokeWidth={2} aria-hidden="true" className="shrink-0 text-[var(--color-brand)]" /> : null}
            </span>
          )
        })}
      </div>
      {footnote ? (
        <div data-testid="reasoning-effort-footnote" className="px-2 pb-1.5 pt-0.5 text-[11px] leading-[1.45] text-[var(--color-text-tertiary)]">{footnote}</div>
      ) : null}
      {onFastModeChange && (
        <div className="mt-1 border-t border-[var(--color-border)] px-2 py-2">
          <Switch
            size="sm"
            checked={fastMode}
            onChange={onFastModeChange}
            label={t('model.openAIFastMode')}
            description={t('model.openAIFastModeDescription')}
          />
        </div>
      )}
    </div>,
    document.body,
  )
}
