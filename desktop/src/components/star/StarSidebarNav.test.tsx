import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'

const pageMocks = vi.hoisted(() => ({ openStarPage: vi.fn(), openExternal: vi.fn() }))
vi.mock('./starPages', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./starPages')>()
  return { ...actual, openStarPage: pageMocks.openStarPage, openExternal: pageMocks.openExternal }
})

import { useStarStore, type StarMode } from '../../stores/starStore'
import { SCHEDULED_TAB_ID, useTabStore } from '../../stores/tabStore'
import { StarSidebarNav } from './StarSidebarNav'

function Item({ label, onClick }: { label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick}>{label}</button>
}

function renderNav(mode: StarMode) {
  useStarStore.setState({ mode })
  return render(
    <StarSidebarNav
      Item={Item as never}
      collapsed={false}
      activeTabId={null}
      onNewSession={() => {}}
      modKey="Ctrl+"
      newSessionLabel="新建会话"
      newTaskLabel="新建任务"
      extensionsLabel="插件"
      scheduledLabel="定时任务"
    />,
  )
}

const labels = () => within(screen.getByTestId('star-sidebar-nav')).getAllByRole('button').map((button) => button.textContent)

describe('StarSidebarNav', () => {
  beforeEach(() => {
    pageMocks.openStarPage.mockReset()
    useStarStore.setState({ desktopConfig: { ads: { icons: [], slides: [] } } as never, loadDesktopConfig: async () => null })
  })

  afterEach(() => {
    useStarStore.setState({ mode: 'work' })
  })

  it.each<StarMode>(['work', 'code', 'design'])('offers no removed or merged entry in %s mode', (mode) => {
    renderNav(mode)
    fireEvent.click(screen.getByRole('button', { name: '更多' }))

    const shown = labels()
    // 灵感社区 is retired, and 日历 is the 日历 view of 定时任务 (2026-12).
    for (const gone of ['远程控制', '应用', 'AI 画布', '意见反馈', '运行时', '开一个自己的AI站', '灵感社区', '日历']) {
      expect(shown).not.toContain(gone)
    }
    expect(shown).toContain('记忆图谱')
    expect(shown).toContain('插件')
    expect(shown).toContain('定时任务')
  })

  // Claude 桌面端：新建 / 搜索 / 项目（测试版）/ Artifacts / 插件，其余收在 更多 里。
  // Artifacts 打开的就是「我的文件」页，所以 更多 里不再重复一行 我的文件。
  it.each<StarMode>(['work', 'code'])('leads with 新建 / 搜索 / 项目 / Artifacts / 插件 and keeps the rest under 更多 in %s mode (Claude-desktop layout)', (mode) => {
    renderNav(mode)
    expect(labels().slice(0, 5)).toEqual(['新建任务', '搜索', '项目', 'Artifacts', '插件'])
    expect(labels()).not.toContain('定时任务')

    fireEvent.click(screen.getByRole('button', { name: 'Artifacts' }))
    expect(pageMocks.openStarPage).toHaveBeenLastCalledWith('files')

    fireEvent.click(screen.getByRole('button', { name: '更多' }))
    const shown = labels()
    expect(shown).toContain('定时任务')
    expect(shown).not.toContain('我的文件')
  })

  it.each<StarMode>(['work', 'code'])('keeps 看板 and 记忆图谱 under 更多 in %s mode', (mode) => {
    renderNav(mode)
    for (const label of ['看板', '记忆图谱']) expect(labels()).not.toContain(label)

    fireEvent.click(screen.getByRole('button', { name: '更多' }))
    const shown = labels()
    for (const label of ['看板', '记忆图谱']) expect(shown).toContain(label)
    fireEvent.click(screen.getByRole('button', { name: '看板' }))
    expect(pageMocks.openStarPage).toHaveBeenLastCalledWith('board')
  })

  // 设计模式的首屏原来有「灵感社区」：现在只剩新建设计、图片与视频、资料库、插件和记忆图谱。
  it('leads design mode without 灵感社区', () => {
    renderNav('design')
    expect(labels().slice(0, 5)).toEqual(['新建设计', '图片与视频', '资料库', '插件', '记忆图谱'])
  })

  it('keeps 我的文件 under 更多 in design mode', () => {
    renderNav('design')
    expect(labels()).not.toContain('我的文件')

    fireEvent.click(screen.getByRole('button', { name: '更多' }))
    const shown = labels()
    expect(shown.filter((label) => label === '我的文件')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '我的文件' }))
    expect(pageMocks.openStarPage).toHaveBeenLastCalledWith('files')
  })

  // PPT and 3D Make are hidden pages: no entry in any mode.
  it.each<StarMode>(['work', 'code', 'design'])('offers no PPT or 3D Make entry in %s mode', (mode) => {
    renderNav(mode)
    fireEvent.click(screen.getByRole('button', { name: '更多' }))

    expect(labels()).not.toContain('PPT')
    expect(labels()).not.toContain('3D Make')
  })

  it('closes a PPT, 3D Make or 灵感社区 tab still open, and none of them opens again', async () => {
    const actual = await vi.importActual<typeof import('./starPages')>('./starPages')
    const tab = (id: 'ppt' | '3d' | 'inspiration' | 'board') => ({ sessionId: actual.starPageTabId(id), title: id, type: 'star-page' as const, status: 'idle' as const })
    useTabStore.setState({ tabs: [tab('3d'), tab('board'), tab('inspiration'), tab('ppt')], activeTabId: actual.starPageTabId('board') })
    try {
      renderNav('work')
      expect(useTabStore.getState().tabs.map(item => item.sessionId)).toEqual([actual.starPageTabId('board')])

      actual.openStarPage('ppt')
      actual.openStarPage('3d')
      actual.openStarPage('inspiration')
      expect(useTabStore.getState().tabs).toHaveLength(1)
      expect(actual.isStarPageHidden('ppt')).toBe(true)
      expect(actual.isStarPageHidden('inspiration')).toBe(true)
      expect(actual.isStarPageHidden('board')).toBe(false)
    } finally {
      useTabStore.setState({ tabs: [], activeTabId: null })
    }
  })

  // 日历并进了定时任务：谁再打开「日历」页（例如看板的「在日历中查看」），都落到定时任务的日历视图。
  it('sends 日历 to the 定时任务 tab, opened on its 日历 view', async () => {
    const actual = await vi.importActual<typeof import('./starPages')>('./starPages')
    localStorage.removeItem('cc-haha.scheduled.view')
    try {
      actual.openStarPage('calendar')
      const { tabs, activeTabId } = useTabStore.getState()
      expect(tabs.map(item => [item.sessionId, item.type])).toEqual([[SCHEDULED_TAB_ID, 'scheduled']])
      expect(activeTabId).toBe(SCHEDULED_TAB_ID)
      expect(localStorage.getItem('cc-haha.scheduled.view')).toBe('calendar')
    } finally {
      useTabStore.setState({ tabs: [], activeTabId: null })
      localStorage.removeItem('cc-haha.scheduled.view')
    }
  })

  // 分销中心 + 开一个自己的AI站 and 记忆图谱 + 运行时 are one page each now.
  it('has one entry for each merged page', () => {
    renderNav('work')
    fireEvent.click(screen.getByRole('button', { name: '更多' }))

    expect(labels().filter((label) => label === '分销中心')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '分销中心' }))
    expect(pageMocks.openStarPage).toHaveBeenLastCalledWith('distribution')
    fireEvent.click(screen.getByRole('button', { name: '记忆图谱' }))
    expect(pageMocks.openStarPage).toHaveBeenLastCalledWith('memory')
  })
})
