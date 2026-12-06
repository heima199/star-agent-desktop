import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import { MentionComposer } from './MentionComposer'

describe('MentionComposer · slash command labels', () => {
  it('shows a known command’s Chinese name after it without changing the text', () => {
    const onChange = vi.fn()
    const { container } = render(
      <MentionComposer value="/star-capability-test 帮我测一下" mentions={[]} onChange={onChange} />,
    )
    const label = container.querySelector('.composer-command-label')
    expect(label).toHaveTextContent('能力测试')
    expect(label).toHaveAttribute('data-command-label', '/star-capability-test')
    // The editor text itself is the raw command the model will receive.
    expect(container.querySelector('[data-composer-editor]')?.textContent).toContain('/star-capability-test')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('adds nothing for an unknown command', () => {
    const { container } = render(<MentionComposer value="/no-such-thing" mentions={[]} onChange={vi.fn()} />)
    expect(container.querySelector('.composer-command-label')).toBeNull()
  })
})
