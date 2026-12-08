import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import {
  Blocks,
  Briefcase,
  Copy,
  Package,
  CalendarClock,
  Code2,
  Ellipsis,
  FolderOpen,
  Globe,
  Images,
  Kanban,
  KeyRound,
  Library,
  Orbit,
  Plus,
  Puzzle,
  Search,
  Share2,
  Wand2,
  type LucideIcon,
} from 'lucide-react'
import { MARKET_TAB_ID, SCHEDULED_TAB_ID, CONNECTORS_TAB_ID, useTabStore } from '../../stores/tabStore'
import { useStarBrand } from '../../stores/starBrandStore'
import { useUIStore } from '../../stores/uiStore'
import { isStarTaskActive, useStarStore } from '../../stores/starStore'
import { STAR_LIBRARY_TAB_ID, STAR_STUDIO_TAB_ID, starStudioTabTitle } from './starTabs'
import { closeHiddenStarPageTabs, openStarPage, starPageTabId, type StarPageId } from './starPages'
import { openStarWeb, starWebTabId } from './starWeb'

type NavItemProps = {
  active: boolean
  collapsed: boolean
  label: string
  onClick: () => void
  icon: ReactNode
  shortcut?: string
  children: ReactNode
}

type Entry = {
  key: string
  label: string
  icon: LucideIcon
  tabId?: string
  run: () => void
  badge?: ReactNode
  shortcut?: string
}

const ICON_STROKE = 1.75
const openTab = (id: string, title: string, type: 'star-studio' | 'star-library' | 'scheduled' | 'market') => () => useTabStore.getState().openTab(id, title, type)
const page = (id: StarPageId): Pick<Entry, 'tabId' | 'run'> => ({ tabId: starPageTabId(id), run: () => openStarPage(id) })
const AD_ICONS: Record<string, LucideIcon> = { code: Code2, briefcase: Briefcase, globe: Globe }

/**
 * The mode-specific part of the sidebar (Work / Code / Design), with
 * 更多 and the operator's 推荐 entries below it.
 */
export function StarSidebarNav({ Item, collapsed, activeTabId, onNewSession, onNewProject, modKey, newSessionLabel, newTaskLabel, extensionsLabel, scheduledLabel }: {
  Item: ComponentType<NavItemProps>
  collapsed: boolean
  activeTabId: string | null
  onNewSession: () => void
  /** 「项目」入口：新建一个项目（选文件夹并命名）。 */
  onNewProject?: () => void
  modKey: string
  /** Work mode names the item a task (Kimi Work style); the other modes keep the session wording. */
  newSessionLabel: string
  newTaskLabel: string
  extensionsLabel: string
  scheduledLabel: string
}) {
  const mode = useStarStore(s => s.mode)
  const running = useStarStore(s => s.tasks.filter(isStarTaskActive).length)
  const config = useStarStore(s => s.desktopConfig)
  const brand = useStarBrand()
  const [moreOpen, setMoreOpen] = useState(false)
  useEffect(() => {
    void useStarStore.getState().loadDesktopConfig()
    // The sidebar is where pages are offered, so it also retires hidden ones.
    closeHiddenStarPageTabs()
  }, [])

  const studioBadge = running > 0 ? <span className="rounded-full bg-[var(--color-brand)] px-1.5 text-[11px] font-semibold leading-4 text-[var(--color-on-primary)]">{running}</span> : undefined
  const entries: Record<string, Entry> = {
    newTask: { key: 'newTask', label: mode === 'design' ? newSessionLabel : newTaskLabel, icon: Plus, run: onNewSession, shortcut: `${modKey}N` },
    // Search sits in the list, under 新建任务 (Claude-desktop style).
    search: { key: 'search', label: '搜索', icon: Search, run: () => useUIStore.getState().openModal('globalSearch'), shortcut: `${modKey}K` },
    // 与 Claude 桌面端一致：项目（测试版）与 Artifacts 两行。
    projects: { key: 'projects', label: '项目', icon: Package, run: () => onNewProject?.(), badge: <span className="rounded-[6px] bg-[var(--color-surface-container-high)] px-1.5 text-[11px] font-normal leading-[18px] text-[var(--color-text-secondary)]">测试版</span> },
    artifacts: { key: 'artifacts', label: 'Artifacts', icon: Copy, ...page('files') },
    newDesign: { key: 'newDesign', label: '新建设计', icon: Plus, ...page('design') },
    board: { key: 'board', label: '看板', icon: Kanban, ...page('board') },
    // One 插件 page in every mode: STAR 首推, the connector catalog and skills.
    plugins: { key: 'plugins', label: extensionsLabel, icon: Puzzle, tabId: MARKET_TAB_ID, run: openTab(MARKET_TAB_ID, extensionsLabel, 'market') },
    scheduled: { key: 'scheduled', label: scheduledLabel, icon: CalendarClock, tabId: SCHEDULED_TAB_ID, run: openTab(SCHEDULED_TAB_ID, scheduledLabel, 'scheduled') },
    // 我的文件: what conversations produced (images, videos, pages, documents).
    files: { key: 'files', label: '我的文件', icon: FolderOpen, ...page('files') },
    studio: { key: 'studio', label: '图片与视频', icon: Wand2, tabId: STAR_STUDIO_TAB_ID, run: openTab(STAR_STUDIO_TAB_ID, starStudioTabTitle(brand.name), 'star-studio'), badge: studioBadge },
    library: { key: 'library', label: '资料库', icon: Images, tabId: STAR_LIBRARY_TAB_ID, run: openTab(STAR_LIBRARY_TAB_ID, '资料库', 'star-library') },
    kb: { key: 'kb', label: '知识库', icon: Library, ...page('kb') },
    distribution: { key: 'distribution', label: '分销中心', icon: Share2, ...page('distribution') },
    memory: { key: 'memory', label: '记忆图谱', icon: Orbit, ...page('memory') },
  }
  // 远程控制 lives in 设置 → 设备连接 now; 应用, AI 画布 (Design covers it) and
  // 意见反馈 are not sidebar entries. 运行时 is a view of the 记忆图谱 page and
  // 开一个自己的AI站 a section of 分销中心, so each pair has one entry.
  // 项目 is no entry: a task's folder is picked under the composer. PPT,
  // 3D Make and 灵感社区 are hidden pages (see isStarPageHidden). 日历 is the
  // 日历 view of 定时任务 now (2026-12), so it has no entry of its own.
  const MODE_ITEMS: Record<typeof mode, string[]> = {
    // 看板 and 记忆图谱 live under 更多 (2026-12) so the top stays short.
    // 定时任务 and 我的文件 joined them under 更多 with the Claude-desktop layout.
    work: ['newTask', 'search', 'projects', 'artifacts', 'plugins'],
    code: ['newTask', 'search', 'projects', 'artifacts', 'plugins'],
    design: ['newDesign', 'studio', 'library', 'plugins', 'memory'],
  }
  const primary = MODE_ITEMS[mode].map(key => entries[key]!)
  const moreKeys = ['scheduled', ...(MODE_ITEMS[mode].includes('artifacts') ? [] : ['files']), 'board', 'memory', 'studio', 'kb', 'distribution'].filter(key => !MODE_ITEMS[mode].includes(key))
  // 推荐 entries open in a tab of the app, one per entry, instead of the system browser.
  const ads: Entry[] = (config?.ads.icons ?? []).map((ad, index) => {
    const tabId = starWebTabId(ad.name, ad.url)
    return {
      key: `ad-${index}`,
      label: ad.name,
      icon: AD_ICONS[ad.icon] ?? Blocks,
      ...(/api/i.test(ad.name)
        ? page('api')
        : { tabId, run: () => openStarWeb(ad.url, { title: ad.name, tabId }) }),
    }
  })

  const render = (entry: Entry) => (
    <Item key={entry.key} active={Boolean(entry.tabId && (activeTabId === entry.tabId || (entry.tabId === MARKET_TAB_ID && activeTabId === CONNECTORS_TAB_ID)))} collapsed={collapsed} label={entry.label} onClick={entry.run}
      icon={<entry.icon size={16} strokeWidth={ICON_STROKE} aria-hidden="true" />} shortcut={entry.shortcut}>
      <span className="flex items-center gap-1.5">{entry.label}{entry.badge ?? null}</span>
    </Item>
  )

  return (
    <div className={`px-2 pb-1 flex flex-col ${collapsed ? 'items-center gap-2' : 'gap-px'}`} data-testid="star-sidebar-nav">
      {primary.map(render)}
      {!collapsed ? (
        <>
          {/* 与 Claude 桌面端一致：「··· 更多」是一行普通导航项，点开在下方展开其余入口。 */}
          <Item active={false} collapsed={false} label={moreOpen ? '收起' : '更多'} onClick={() => setMoreOpen(open => !open)}
            icon={<Ellipsis size={16} strokeWidth={ICON_STROKE} aria-hidden="true" />}>
            {moreOpen ? '收起' : '更多'}
          </Item>
          {moreOpen ? (
            <>
              {moreKeys.map(key => render(entries[key]!))}
              {ads.length ? <div className="mt-1.5 px-2 pb-0.5 text-[11px] text-[var(--color-text-tertiary)]">推荐</div> : null}
              {ads.map(render)}
              {!ads.length ? render({ key: 'api', label: 'API 接入', icon: KeyRound, ...page('api') }) : null}
            </>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
