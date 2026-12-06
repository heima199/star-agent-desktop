import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { cx } from '@/lib/cx'
import { formatStarBrand } from '@/lib/starBrand'
import { getStarBrandName, useStarBrand } from '@/stores/starBrandStore'
import { MarketIcon, PillTabs } from '../pages/StarPageShell'
import { MARKET_PLUGINS, PLUGIN_CATEGORIES, type MarketPlugin, type PluginCategoryId } from './pluginCatalog'
import { runPluginAction } from './marketActions'

type PluginState = { label: string; disabled?: boolean }

/**
 * STAR's picks other than connectors: the connector catalog under this part
 * lists those with their live status, so a pick here would repeat its card.
 */
const PICKS = MARKET_PLUGINS.filter(plugin => plugin.action.type !== 'connector')
/** Picks shown per category before 查看全部: three rows of the widest grid. */
const COLLAPSED_PICKS = 9
const PICK_CATEGORIES = PLUGIN_CATEGORIES.filter(category =>
  category.id === 'all' || PICKS.some(plugin => plugin.categories.includes(category.id as PluginCategoryId)))

const matchesPick = (plugin: MarketPlugin, q: string) => plugin.name.toLowerCase().includes(q) || formatStarBrand(plugin.desc, getStarBrandName()).toLowerCase().includes(q)

/** Whether a search on the 插件 page finds anything in the STAR part (its scene cards are not searched). */
export function starRecommendMatches(query: string): boolean {
  const q = query.trim().toLowerCase()
  return !q || PICKS.some(plugin => matchesPick(plugin, q))
}

function stateOf(plugin: MarketPlugin): PluginState {
  switch (plugin.action.type) {
    case 'star': return { label: '使用' }
    case 'page': return { label: '打开' }
    case 'settings': return { label: '设置' }
    case 'skill':
    case 'connector': return { label: '安装' }
    case 'soon': return { label: '即将上线', disabled: true }
  }
}

/**
 * STAR's picks at the top of the 插件 page, above the connector catalog, with
 * their categories. The page used to head them with a STAR 首推 title, scene
 * cards, the built-in plugins' switches and the capability test; those are no
 * longer shown here (the built-in plugins keep their enabled state). `query`
 * is the page's search text; the category pills step aside while it is set.
 */
export function StarRecommend({ query = '' }: { query?: string } = {}) {
  const brand = useStarBrand()
  const [category, setCategory] = useState<PluginCategoryId | 'all'>('all')
  const [expanded, setExpanded] = useState(false)
  const q = query.trim().toLowerCase()
  const picks = useMemo(() => q
    ? PICKS.filter(plugin => matchesPick(plugin, q))
    : category === 'all' ? PICKS : PICKS.filter(plugin => plugin.categories.includes(category)), [category, q])
  const shownPicks = q || expanded ? picks : picks.slice(0, COLLAPSED_PICKS)

  return (
    <section className="flex flex-col gap-4" data-testid="star-recommend">
      {picks.length > 0 ? (
        <div data-testid="star-picks">
          {!q ? <PillTabs items={PICK_CATEGORIES} value={category} onChange={value => { setCategory(value); setExpanded(false) }} size="sm" /> : null}
          <div className={cx('grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-x-6 gap-y-1', !q && 'mt-3')}>
            {shownPicks.map(plugin => {
              const state = stateOf(plugin)
              return (
                <div key={plugin.key} className="flex items-center gap-3 rounded-[var(--radius-md)] px-2 py-3 hover:bg-[var(--color-surface-hover)]">
                  <MarketIcon icon={plugin.icon} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[14px] font-medium text-[var(--color-text-primary)]">
                      <span className="truncate">{plugin.name}</span>
                      {plugin.member ? <span className="shrink-0 rounded-[var(--radius-xs)] px-1 text-[11px] leading-4 text-[var(--color-text-accent)] ring-1 ring-[var(--color-border)]">会员</span> : null}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[12px] leading-[18px] text-[var(--color-text-tertiary)]">{brand.format(plugin.desc)}</div>
                  </div>
                  <button type="button" disabled={state.disabled}
                    onClick={() => void runPluginAction(plugin.action, plugin.name)}
                    className={cx('inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-[var(--radius-md)] border px-2.5 text-[12px] transition-colors',
                      state.disabled
                        ? 'cursor-default border-[var(--color-border)] text-[var(--color-text-tertiary)] opacity-70'
                        : 'border-[var(--color-border)] text-[var(--color-text-primary)] hover:bg-[var(--color-surface-container)]')}>
                    {!state.disabled && state.label === '安装' ? <Plus size={12} aria-hidden="true" /> : null}
                    {state.label}
                  </button>
                </div>
              )
            })}
          </div>
          {!q && picks.length > COLLAPSED_PICKS ? (
            <button type="button" onClick={() => setExpanded(value => !value)} className="mt-2 px-2 text-[12px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
              {expanded ? '收起' : `查看全部 ${picks.length} 个`}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
