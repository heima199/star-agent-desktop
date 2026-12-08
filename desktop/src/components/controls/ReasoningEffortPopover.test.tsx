import { createRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ReasoningEffortPopover } from './ReasoningEffortPopover'
import { useSettingsStore } from '../../stores/settingsStore'

const options = ['low', 'medium', 'high', 'xhigh', 'max'] as const
const labels = {
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极高',
  max: '最大',
}

beforeEach(() => {
  useSettingsStore.setState({ locale: 'zh' })
})

afterEach(cleanup)

function renderPopover(overrides: Partial<React.ComponentProps<typeof ReasoningEffortPopover>> = {}) {
  const anchorRef = createRef<HTMLButtonElement>()
  const onChange = vi.fn()
  const onClose = vi.fn()
  const view = render(
    <>
      <button ref={anchorRef}>5.6 Sol 极高</button>
      <ReasoningEffortPopover
        open
        anchorRef={anchorRef}
        options={[...options]}
        value="xhigh"
        labels={labels}
        onChange={onChange}
        onClose={onClose}
        {...overrides}
      />
      <button>外部区域</button>
    </>,
  )
  return { ...view, anchorRef, onChange, onClose }
}

describe('ReasoningEffortPopover', () => {
  // Claude 桌面端的推理强度菜单：一句说明，下面竖排各档位，选中的打勾。
  it('renders the effort as a vertical list of levels inside the shared menu sheet', () => {
    renderPopover()

    const popover = screen.getByTestId('reasoning-effort-popover')
    expect(popover).toHaveStyle({ width: '300px' })
    expect(popover).toHaveClass('rounded-[var(--radius-lg)]', 'border-[var(--color-border)]', 'shadow-[var(--shadow-dropdown)]', 'p-1')
    expect(screen.getByTestId('reasoning-effort-description')).toHaveTextContent('投入程度越高')
    const slider = screen.getByRole('slider', { name: '思考强度' })
    expect(slider).toHaveAttribute('aria-orientation', 'vertical')
    expect(slider).toHaveClass('flex-col')
    expect(screen.getAllByTestId('reasoning-effort-stop').map((stop) => stop.textContent))
      .toEqual(['低', '中', '高', '极高', '最大'])
  })

  it('checks only the selected level, without the brand fill on the row', () => {
    renderPopover()

    const stops = screen.getAllByTestId('reasoning-effort-stop')
    const selected = stops.filter((stop) => stop.hasAttribute('data-selected'))
    expect(selected).toHaveLength(1)
    expect(selected[0]).toHaveTextContent('极高')
    expect(selected[0]).toHaveClass('font-medium')
    expect(selected[0]!.querySelectorAll('svg')).toHaveLength(1)
    for (const stop of stops) {
      if (stop !== selected[0]) expect(stop.querySelector('svg')).toBeNull()
      // 品牌色只给那个勾，不铺满整行。
      expect(stop.className).not.toContain('--color-brand')
      expect(stop.className).not.toMatch(/\/\d+/)
    }
  })

  it('tags the model default as recommended', () => {
    renderPopover({ recommended: 'medium' })

    const recommended = screen.getByTestId('reasoning-effort-recommended')
    expect(recommended).toHaveTextContent('推荐')
    expect(recommended.closest('[data-testid="reasoning-effort-stop"]')).toHaveTextContent('中')
  })

  it('renders every model-supported stop and exposes the selected localized value', () => {
    renderPopover()

    const slider = screen.getByRole('slider', { name: '思考强度' })
    expect(slider).toHaveAttribute('aria-valuemin', '0')
    expect(slider).toHaveAttribute('aria-valuemax', '4')
    expect(slider).toHaveAttribute('aria-valuenow', '3')
    expect(slider).toHaveAttribute('aria-valuetext', '极高')
    expect(screen.getAllByTestId('reasoning-effort-stop')).toHaveLength(5)
    expect(screen.getByText('极高')).toBeInTheDocument()
    // `--color-border-focus` is the app-wide focus token; the raw brand color
    // here predated it.
    expect(slider).toHaveClass('focus-visible:ring-[var(--color-border-focus)]')
  })

  it('selects the level that is clicked', () => {
    const { onChange } = renderPopover()

    fireEvent.click(screen.getAllByTestId('reasoning-effort-stop')[2]!)

    expect(onChange).toHaveBeenCalledWith('high')
  })

  it('supports keyboard navigation and clamps at supported endpoints', () => {
    const { onChange, rerender, anchorRef } = renderPopover({ value: 'low' })
    const slider = screen.getByRole('slider', { name: '思考强度' })

    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    fireEvent.keyDown(slider, { key: 'End' })

    expect(onChange.mock.calls).toEqual([['medium'], ['max']])

    rerender(
      <ReasoningEffortPopover
        open
        anchorRef={anchorRef}
        options={[...options]}
        value="max"
        labels={labels}
        onChange={onChange}
        onClose={vi.fn()}
      />,
    )
    fireEvent.keyDown(screen.getByRole('slider', { name: '思考强度' }), { key: 'ArrowRight' })
    expect(onChange.mock.calls).toEqual([['medium'], ['max']])
  })

  it('closes on Escape and outside pointer interaction', () => {
    const { onClose } = renderPopover()
    const slider = screen.getByRole('slider', { name: '思考强度' })

    fireEvent.keyDown(slider, { key: 'Escape' })
    fireEvent.pointerDown(screen.getByRole('button', { name: '外部区域' }))

    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
