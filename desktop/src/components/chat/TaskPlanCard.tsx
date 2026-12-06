import { CircleCheck, CircleDashed, Circle } from 'lucide-react'
import { useTranslation } from '../../i18n'
import type { TodoItem } from './toolCallPresentation'

/**
 * The agent's current plan (its latest TodoWrite) as a card that stays in the
 * transcript, open even when the run's activity is folded: done steps get a
 * filled check, the step under way a dashed ring and full weight, the rest an
 * empty ring. Neutral tones only — the plan is information, not a status alarm.
 */
export function TaskPlanCard({ todos }: { todos: TodoItem[] }) {
  const t = useTranslation()
  if (todos.length === 0) return null
  const done = todos.filter((todo) => todo.status === 'completed').length
  return (
    <section
      data-testid="task-plan-card"
      aria-label={t('chat.taskPlan.title')}
      className="mt-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] px-3 py-2.5"
    >
      <div className="mb-1.5 flex items-center gap-2 text-[12px] text-[var(--color-text-tertiary)]">
        <span className="min-w-0 flex-1 truncate">{t('chat.taskPlan.title')}</span>
        <span className="shrink-0 font-mono tabular-nums">{done}/{todos.length}</span>
      </div>
      <ul className="grid gap-0.5">
        {todos.map((todo, index) => {
          const Icon = todo.status === 'completed' ? CircleCheck : todo.status === 'in_progress' ? CircleDashed : Circle
          return (
            <li
              key={`${index}:${todo.content}`}
              data-plan-status={todo.status}
              className="flex min-h-[26px] items-start gap-2 py-0.5 text-[13px] leading-5"
            >
              <Icon
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className={`mt-0.5 shrink-0 ${todo.status === 'pending' ? 'text-[var(--color-text-tertiary)]' : 'text-[var(--color-text-secondary)]'}`}
              />
              <span
                className={
                  todo.status === 'completed'
                    ? 'text-[var(--color-text-secondary)]'
                    : todo.status === 'in_progress'
                      ? 'font-medium text-[var(--color-text-primary)]'
                      : 'text-[var(--color-text-secondary)]'
                }
              >
                {todo.content}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
