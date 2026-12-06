import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'

const pageMocks = vi.hoisted(() => ({ openStarPage: vi.fn() }))
vi.mock('./starPages', () => ({ openStarPage: pageMocks.openStarPage }))

import { useStarStore } from '../../stores/starStore'
import { useUIStore } from '../../stores/uiStore'
import { STAR_MODES, StarModeSwitch } from './StarModeSwitch'

const MODE_STORAGE_KEY = 'cc-haha.star.mode'

describe('StarModeSwitch', () => {
  const requestNewSession = vi.fn()
  const originalRequestNewSession = useUIStore.getState().requestNewSession

  beforeEach(() => {
    pageMocks.openStarPage.mockReset()
    requestNewSession.mockReset()
    useUIStore.setState({ requestNewSession })
    useStarStore.setState({ mode: 'work' })
  })

  afterEach(() => {
    useUIStore.setState({ requestNewSession: originalRequestNewSession })
    window.localStorage.removeItem(MODE_STORAGE_KEY)
  })

  it('offers only Work and Code in a rounded pill, without Chat or Design', () => {
    render(<StarModeSwitch collapsed={false} />)

    const group = screen.getByRole('radiogroup', { name: '工作模式' })
    expect(within(group).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Work', 'Code'])
    expect(group).toHaveClass('grid-cols-2', 'rounded-[var(--radius-full)]')
    for (const radio of within(group).getAllByRole('radio')) {
      expect(radio).toHaveClass('rounded-[var(--radius-full)]')
    }
    expect(within(group).getByRole('radio', { name: 'Work' })).toHaveAttribute('aria-checked', 'true')
    expect(STAR_MODES.map((mode) => mode.value)).toEqual(['work', 'code'])
  })

  it('opens the new-session page when switching modes', () => {
    render(<StarModeSwitch collapsed={false} />)

    fireEvent.click(screen.getByRole('radio', { name: 'Code' }))
    expect(useStarStore.getState().mode).toBe('code')
    expect(pageMocks.openStarPage).not.toHaveBeenCalled()
    expect(requestNewSession).toHaveBeenCalledTimes(1)
    expect(window.localStorage.getItem(MODE_STORAGE_KEY)).toBe('code')
  })

  it('cycles between Work and Code from the collapsed button', () => {
    useStarStore.setState({ mode: 'code' })
    render(<StarModeSwitch collapsed />)

    fireEvent.click(screen.getByRole('button', { name: '当前 Code，切换到 Work' }))
    expect(useStarStore.getState().mode).toBe('work')
  })

  it('lands a stored retired Chat or Design mode on Work', async () => {
    window.localStorage.setItem(MODE_STORAGE_KEY, 'chat')
    vi.resetModules()
    const { useStarStore: freshStore } = await import('../../stores/starStore')
    expect(freshStore.getState().mode).toBe('work')

    window.localStorage.setItem(MODE_STORAGE_KEY, 'design')
    vi.resetModules()
    const { useStarStore: designStore } = await import('../../stores/starStore')
    expect(designStore.getState().mode).toBe('work')
  })
})
