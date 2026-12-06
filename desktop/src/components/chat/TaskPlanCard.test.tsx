import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'

vi.mock('../../i18n', () => ({ useTranslation: () => (key: string) => (key === 'chat.taskPlan.title' ? '任务规划' : key) }))

import { TaskPlanCard } from './TaskPlanCard'

describe('TaskPlanCard', () => {
  it('lists every step with its status and counts the finished ones', () => {
    render(
      <TaskPlanCard
        todos={[
          { content: '修完测试', status: 'completed' },
          { content: '任务列表支持置顶', status: 'in_progress' },
          { content: '窗口验证', status: 'pending' },
        ]}
      />,
    )
    const card = screen.getByRole('region', { name: '任务规划' })
    expect(card).toHaveTextContent('1/3')
    expect(screen.getByText('任务列表支持置顶').closest('li')).toHaveAttribute('data-plan-status', 'in_progress')
    expect(screen.getByText('任务列表支持置顶')).toHaveClass('font-medium')
    expect(screen.getByText('窗口验证').closest('li')).toHaveAttribute('data-plan-status', 'pending')
  })

  it('renders nothing for an empty plan', () => {
    const { container } = render(<TaskPlanCard todos={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
