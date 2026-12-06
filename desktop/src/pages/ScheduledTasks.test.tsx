import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom'

import { ScheduledTasks } from './ScheduledTasks'
import { openScheduledTasks } from '@/components/tasks/scheduledView'
import { useSettingsStore } from '@/stores/settingsStore'
import { SCHEDULED_TAB_ID, useTabStore } from '@/stores/tabStore'
import { useTaskStore } from '@/stores/taskStore'
import type { CronTask } from '@/types/task'

/** The persisted key is part of the contract: renaming it silently resets everyone's choice. */
const VIEW_KEY = 'cc-haha.scheduled.view'

const weekly: CronTask = {
  id: 'weekly',
  name: 'Weekly review',
  cron: '0 9 * * 1',
  prompt: 'Review the week',
  enabled: true,
  recurring: true,
  createdAt: 0,
}

async function renderPage() {
  // `fetchTasks` resolves after mount and flips the page to initialized; keep that inside act().
  await act(async () => {
    render(<ScheduledTasks />)
  })
}

function viewTab(name: 'List' | 'Calendar'): HTMLElement {
  return within(screen.getByRole('tablist', { name: 'View' })).getByRole('tab', { name })
}

/** 日历视图按需加载，等它出现。 */
const findCalendar = () => screen.findByTestId('calendar-page')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 6, 15, 10, 30))
  localStorage.clear()
  useSettingsStore.setState({ locale: 'en' })
  useTaskStore.setState({ tasks: [weekly], loaded: true, isLoading: false, error: null, fetchTasks: vi.fn(async () => {}) })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  localStorage.clear()
  useTaskStore.setState(useTaskStore.getInitialState(), true)
  useSettingsStore.setState(useSettingsStore.getInitialState(), true)
  useTabStore.setState({ tabs: [], activeTabId: null })
})

describe('ScheduledTasks view switch', () => {
  it('opens on the list, with 列表 / 日历 offered as tabs in the header', async () => {
    await renderPage()

    const tabs = screen.getByRole('tablist', { name: 'View' })
    expect(within(tabs).getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['List', 'Calendar'])
    expect(viewTab('List')).toHaveAttribute('aria-selected', 'true')
    expect(viewTab('Calendar')).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByText('Total Tasks')).toBeInTheDocument()
    expect(screen.queryByTestId('calendar-page')).not.toBeInTheDocument()
  })

  it('switches to the calendar and keeps it for the next visit', async () => {
    await renderPage()

    fireEvent.click(viewTab('Calendar'))
    expect(viewTab('Calendar')).toHaveAttribute('aria-selected', 'true')
    expect(await findCalendar()).toBeInTheDocument()
    expect(screen.getByTestId('calendar-title')).toHaveTextContent('2026年7月')
    expect(screen.queryByText('Total Tasks')).not.toBeInTheDocument()
    expect(localStorage.getItem(VIEW_KEY)).toBe('calendar')

    cleanup()
    await renderPage()
    expect(viewTab('Calendar')).toHaveAttribute('aria-selected', 'true')
    expect(await findCalendar()).toBeInTheDocument()

    fireEvent.click(viewTab('List'))
    expect(localStorage.getItem(VIEW_KEY)).toBe('list')
    expect(screen.queryByTestId('calendar-page')).not.toBeInTheDocument()
    expect(screen.getByText('Total Tasks')).toBeInTheDocument()
  })

  it('reads a stored value it does not know as the list', async () => {
    localStorage.setItem(VIEW_KEY, 'board')
    await renderPage()
    expect(viewTab('List')).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByTestId('calendar-page')).not.toBeInTheDocument()
  })

  // 侧栏的「日历」页并进来了：日历视图就是那张完整日历，日程、看板截止、自动化和足迹都在。
  it('shows the full calendar, with every layer, before the first task', async () => {
    localStorage.setItem(VIEW_KEY, 'calendar')
    useTaskStore.setState({ tasks: [] })
    await renderPage()
    expect(viewTab('Calendar')).toHaveAttribute('aria-selected', 'true')
    await findCalendar()

    const layers = within(screen.getByTestId('calendar-layers'))
    for (const layer of ['我的日程', '任务截止日', '自动化（定时任务）', '学习足迹']) {
      expect(layers.getByText(layer)).toBeInTheDocument()
    }
    expect(screen.getByTestId('calendar-new-event')).toBeInTheDocument()
    // The page's own action stays in the head of the calendar view.
    expect(screen.getByRole('button', { name: '+ New task' })).toBeInTheDocument()
    expect(screen.queryByText('No scheduled tasks yet')).not.toBeInTheDocument()
  })

  it('keeps the list view’s empty state without a calendar', async () => {
    useTaskStore.setState({ tasks: [] })
    await renderPage()
    expect(viewTab('List')).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByTestId('calendar-page')).not.toBeInTheDocument()
    expect(screen.getByText('No scheduled tasks yet')).toBeInTheDocument()
  })

  it('opens the same task editor the list uses from a run on the calendar', async () => {
    localStorage.setItem(VIEW_KEY, 'calendar')
    await renderPage()
    await findCalendar()

    // 0 9 * * 1: the Monday after "today" (Wed 15 July) has the 09:00 run.
    const monday = document.querySelector<HTMLElement>('[data-testid="calendar-day-cell"][data-date="2026-07-20"]')!
    fireEvent.click(within(monday).getByRole('button', { name: /Weekly review/ }))
    expect(useTaskStore.getState().editorTaskId).toBe('weekly')
  })

  it('keeps the calendar up when tasks fail to load, and says so in the head', async () => {
    localStorage.setItem(VIEW_KEY, 'calendar')
    useTaskStore.setState({ tasks: [], error: 'Server unreachable' })
    await renderPage()
    await findCalendar()
    expect(screen.getByRole('alert')).toHaveTextContent('Server unreachable')
  })

  it('follows a switch asked for elsewhere while it is open', async () => {
    await renderPage()
    expect(viewTab('List')).toHaveAttribute('aria-selected', 'true')

    act(() => openScheduledTasks('calendar'))
    expect(viewTab('Calendar')).toHaveAttribute('aria-selected', 'true')
    expect(await findCalendar()).toBeInTheDocument()
    expect(useTabStore.getState().activeTabId).toBe(SCHEDULED_TAB_ID)

    // 日历里的「自动化」一行切回任务列表。
    fireEvent.click(within(screen.getByTestId('calendar-workspace-stats')).getByRole('button', { name: /自动化/ }))
    expect(viewTab('List')).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByTestId('calendar-page')).not.toBeInTheDocument()
    expect(localStorage.getItem(VIEW_KEY)).toBe('list')
  })
})
