import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import { buildSidebarTaskGroups } from './sidebarTaskGroups'
import { SidebarTaskList } from './SidebarTaskList'
import {
  SIDEBAR_TASK_MARKS_STORAGE_KEY,
  readSidebarTaskMarks,
  useSidebarTaskMarksStore,
} from '../../stores/sidebarTaskMarksStore'
import type { SessionListItem } from '../../types/session'

const NOW = new Date('2026-12-06T12:00:00').getTime()

function session(id: string, modifiedAt = '2026-12-06T10:00:00'): SessionListItem {
  return {
    id,
    title: `Task ${id}`,
    createdAt: modifiedAt,
    modifiedAt,
    messageCount: 1,
    projectPath: '/repo',
    workDir: '/repo',
    workDirExists: true,
  } as SessionListItem
}

const t = ((key: string) => key) as Parameters<typeof SidebarTaskList>[0]['t']

function renderList(props: Partial<Parameters<typeof SidebarTaskList>[0]> = {}) {
  const groups = buildSidebarTaskGroups([session('a'), session('b')], new Set(), NOW, new Set(['b']))
  return render(
    <SidebarTaskList
      groups={groups}
      activeTabId={null}
      runningSessionIds={new Set()}
      attentionSessionIds={new Set()}
      selectedSessionIds={new Set()}
      isBatchMode={false}
      renamingId={null}
      renameValue=""
      workspaceLabelFor={() => 'repo'}
      onRenameChange={vi.fn()}
      onFinishRename={vi.fn()}
      onCancelRename={vi.fn()}
      onSessionClick={vi.fn()}
      onSessionContextMenu={vi.fn()}
      t={t}
      {...props}
    />,
  )
}

describe('sidebar task marks', () => {
  beforeEach(() => {
    window.localStorage.removeItem(SIDEBAR_TASK_MARKS_STORAGE_KEY)
    useSidebarTaskMarksStore.setState({ pinned: new Set(), unread: new Set(), collapsedGroups: new Set() })
  })

  it('puts pinned tasks in their own group on top, without repeating them below', () => {
    const groups = buildSidebarTaskGroups([session('a'), session('b')], new Set(['b']), NOW, new Set(['b']))
    expect(groups.map((group) => group.id)).toEqual(['pinned', 'today'])
    expect(groups[0]!.sessions.map((s) => s.id)).toEqual(['b'])
    expect(groups[1]!.sessions.map((s) => s.id)).toEqual(['a'])
  })

  it('folds a group to its header and opens it again', () => {
    const onToggleGroup = vi.fn()
    const { rerender } = renderList({ onToggleGroup })
    fireEvent.click(screen.getByTestId('sidebar-task-fold-today'))
    expect(onToggleGroup).toHaveBeenCalledWith('today')

    rerender(
      <SidebarTaskList
        groups={buildSidebarTaskGroups([session('a'), session('b')], new Set(), NOW, new Set(['b']))}
        collapsedGroupIds={new Set(['today'])}
        activeTabId={null}
        runningSessionIds={new Set()}
        attentionSessionIds={new Set()}
        selectedSessionIds={new Set()}
        isBatchMode={false}
        renamingId={null}
        renameValue=""
        workspaceLabelFor={() => 'repo'}
        onRenameChange={vi.fn()}
        onFinishRename={vi.fn()}
        onCancelRename={vi.fn()}
        onSessionClick={vi.fn()}
        onSessionContextMenu={vi.fn()}
        t={t}
      />,
    )
    expect(screen.getByTestId('sidebar-task-fold-today')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Task a')).not.toBeVisible()
    expect(screen.getByText('Task b')).toBeVisible()
  })

  it('shows an unread dot until the task is the open one', () => {
    const { unmount } = renderList({ unreadSessionIds: new Set(['a']) })
    expect(screen.getByTestId('sidebar-task-unread')).toBeInTheDocument()
    unmount()
    renderList({ unreadSessionIds: new Set(['a']), activeTabId: 'a' })
    expect(screen.queryByTestId('sidebar-task-unread')).toBeNull()
  })

  it('keeps marks across a reload and reads a missing value as nothing marked', () => {
    expect(readSidebarTaskMarks().pinned.size).toBe(0)
    useSidebarTaskMarksStore.getState().togglePinned('a')
    useSidebarTaskMarksStore.getState().setUnread('b', true)
    useSidebarTaskMarksStore.getState().toggleGroupCollapsed('today')

    const reread = readSidebarTaskMarks()
    expect([...reread.pinned]).toEqual(['a'])
    expect([...reread.unread]).toEqual(['b'])
    expect([...reread.collapsedGroups]).toEqual(['today'])

    window.localStorage.setItem(SIDEBAR_TASK_MARKS_STORAGE_KEY, '{not json')
    expect(readSidebarTaskMarks().unread.size).toBe(0)
  })
})
