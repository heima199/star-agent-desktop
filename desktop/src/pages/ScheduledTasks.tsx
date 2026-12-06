import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { CalendarDays, Info, List } from 'lucide-react'
import { useTaskStore } from '../stores/taskStore'
import { useUIStore } from '../stores/uiStore'
import { useTranslation } from '../i18n'
import { Button } from '@/components/ui/Button'
import { ErrorState } from '@/components/ui/ErrorState'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Spinner } from '@/components/ui/Spinner'
import { onTaskViewChange, readTaskView, writeTaskView, type TaskView } from '@/components/tasks/scheduledView'
import { TaskList } from '../components/tasks/TaskList'
import { TaskEmptyState } from '../components/tasks/TaskEmptyState'
import { NewTaskModal } from '../components/tasks/NewTaskModal'
import { StarTaskTemplates, type StarTaskTemplate } from '../components/star/StarTaskTemplates'

// 日历视图按需加载：定时任务页在主包里，日历连同它的弹窗和模型只在切到「日历」时才拉。
const CalendarPage = lazy(() => import('./star/calendar/CalendarPage').then(m => ({ default: m.CalendarPage })))

export function ScheduledTasks() {
  const { tasks, fetchTasks, isLoading, error } = useTaskStore()
  const { activeModal, openModal, closeModal } = useUIStore()
  const t = useTranslation()
  const [initialized, setInitialized] = useState(false)
  // The template the open editor started from (none for a blank task).
  const [template, setTemplate] = useState<StarTaskTemplate | null>(null)
  const [view, setView] = useState<TaskView>(readTaskView)

  // 别处（看板的「在日历中查看」、日历里的「自动化」）要求切视图时，已打开的页面跟着切。
  useEffect(() => onTaskViewChange(setView), [])

  const changeView = (next: TaskView) => {
    setView(next)
    writeTaskView(next)
  }

  useEffect(() => {
    fetchTasks().then(() => setInitialized(true))
  }, [fetchTasks])

  const openBlank = () => {
    setTemplate(null)
    openModal('new-task')
  }
  const openTemplate = (picked: StarTaskTemplate) => {
    setTemplate(picked)
    openModal('new-task')
  }

  // Page head: 22 semibold title, 13 tertiary description, the one primary
  // action on the right — the same head every list page uses. The 列表 / 日历
  // switch sits just before that action. Both views share it.
  const header = (
    <header className="flex items-end gap-4">
      <div className="min-w-0 flex-1">
        <h1 className="text-[22px] font-semibold leading-[1.3] text-[var(--color-text-primary)]">
          {t('scheduledPage.title')}
        </h1>
        <p className="mt-1.5 text-[13px] leading-[1.6] text-[var(--color-text-tertiary)]">
          {(() => {
            const parts = t('scheduledPage.subtitle').split('{code}')
            return (
              <>
                {parts[0]}
                <code className="rounded-[var(--radius-xs)] bg-[var(--color-surface-container)] px-1.5 py-px font-mono text-[12px] text-[var(--color-text-primary)]">
                  /schedule
                </code>
                {parts[1]}
              </>
            )
          })()}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <SegmentedControl<TaskView>
          as="tablist"
          appearance="chip"
          size="sm"
          label={t('scheduledPage.view.label')}
          value={view}
          onChange={changeView}
          items={[
            { value: 'list', label: t('scheduledPage.view.list'), icon: <List size={14} strokeWidth={1.75} aria-hidden="true" /> },
            { value: 'calendar', label: t('scheduledPage.view.calendar'), icon: <CalendarDays size={14} strokeWidth={1.75} aria-hidden="true" /> },
          ]}
        />
        {/* The label carries its own "+", so no icon beside it. */}
        <Button size="base" onClick={openBlank}>{t('tasks.newTask')}</Button>
      </div>
    </header>
  )

  const newTaskModal: ReactNode = activeModal === 'new-task' ? (
    <NewTaskModal
      key={template?.id ?? 'blank'}
      open
      template={template ?? undefined}
      onClose={() => {
        closeModal()
        setTemplate(null)
      }}
    />
  ) : null

  if (view === 'calendar') {
    // 日历视图铺满整页：日程、看板截止日期、定时任务的运行和对话足迹都在这一张日历上，
    // 原来侧栏单独的「日历」页并到了这里。任务读取失败也照样显示日历，只在页头提示一行。
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-[var(--color-surface)]">
        <div className="shrink-0 border-b border-[var(--color-border)] px-8 pb-4 pt-7">
          {header}
          {error && tasks.length === 0 ? (
            <div role="alert" className="mt-3 flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-error-container)] px-3 py-2 text-[13px] leading-[1.5] text-[var(--color-on-error-container)]">
              <span className="min-w-0 flex-1 truncate">{error}</span>
              <Button size="sm" variant="secondary" onClick={() => void fetchTasks()}>{t('common.retry')}</Button>
            </div>
          ) : null}
        </div>
        <div className="min-h-0 flex-1">
          <Suspense fallback={(
            <div className="flex items-center justify-center py-16">
              <Spinner size={20} tone="brand" label={t('common.loading')} />
            </div>
          )}>
            <CalendarPage />
          </Suspense>
        </div>
        {newTaskModal}
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--color-surface)]">
      <div className="mx-auto max-w-[960px] px-10 pb-16 pt-9">
        {header}

        {/* Desktop-online notice: a standing condition, not a fault, so it is
            the light info strip rather than a warning or the brand wash. */}
        <div className="mt-5 flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-info-container)] px-3 py-2 text-[13px] leading-[1.5] text-[var(--color-on-info-container)]">
          <Info size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          <span>{t('scheduledPage.desktopNotice')}</span>
        </div>

        {/* Templates lead while the list is empty, and follow it once there are tasks. */}
        {initialized && tasks.length === 0 ? (
          <div className="mt-5">
            <StarTaskTemplates onPick={openTemplate} />
          </div>
        ) : null}

        {/* Content */}
        <div className="mt-5">
          {!initialized && isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Spinner size={20} tone="brand" label={t('common.loading')} />
            </div>
          ) : error && tasks.length === 0 ? (
            // Without this the store's error falls through to the empty state,
            // so a failed load reads as "you have no tasks".
            <ErrorState
              title={t('common.error')}
              detail={error}
              onRetry={() => void fetchTasks()}
              retryLabel={t('common.retry')}
            />
          ) : tasks.length === 0 ? (
            <TaskEmptyState onCreateTask={openBlank} />
          ) : (
            <TaskList tasks={tasks} />
          )}
        </div>

        {initialized && tasks.length > 0 ? (
          <div className="mt-8">
            <StarTaskTemplates onPick={openTemplate} />
          </div>
        ) : null}
      </div>

      {newTaskModal}
    </div>
  )
}
