import { t } from '@/i18n'
import { SCHEDULED_TAB_ID, useTabStore } from '@/stores/tabStore'

/** 定时任务页的两个视图：任务列表，和合并进来的完整日历（2026-12 起侧栏不再单列「日历」）。 */
export type TaskView = 'list' | 'calendar'

/**
 * 列表 / 日历 的选择跨页面保留。键名是契约的一部分：改名会悄悄重置所有人的选择，
 * 所以沿用旧键名。认不出的值一律当列表。
 */
export const TASK_VIEW_STORAGE_KEY = 'cc-haha.scheduled.view'
const TASK_VIEW_EVENT = 'scheduled:view'

export function readTaskView(): TaskView {
  try {
    return localStorage.getItem(TASK_VIEW_STORAGE_KEY) === 'calendar' ? 'calendar' : 'list'
  } catch {
    return 'list'
  }
}

/** 记下选择，并通知已经打开的定时任务页切过去。 */
export function writeTaskView(view: TaskView): void {
  try {
    localStorage.setItem(TASK_VIEW_STORAGE_KEY, view)
  } catch {
    // 锁死的 WebView 里可能没有 storage；本次访问照样能切换。
  }
  window.dispatchEvent(new CustomEvent<TaskView>(TASK_VIEW_EVENT, { detail: view }))
}

export function onTaskViewChange(listener: (view: TaskView) => void): () => void {
  const handle = (event: Event) => {
    const view = (event as CustomEvent<unknown>).detail
    if (view === 'list' || view === 'calendar') listener(view)
  }
  window.addEventListener(TASK_VIEW_EVENT, handle)
  return () => window.removeEventListener(TASK_VIEW_EVENT, handle)
}

/** 打开（或切到）定时任务标签页，并停在指定视图。原来的「日历」页就是这里的日历视图。 */
export function openScheduledTasks(view: TaskView): void {
  writeTaskView(view)
  useTabStore.getState().openTab(SCHEDULED_TAB_ID, t('sidebar.scheduled'), 'scheduled')
}
