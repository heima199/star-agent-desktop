import { cleanup, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { StarChatModel } from '../../api/star'
import { StarModelPanel, starModelTags } from './StarModelPanel'

afterEach(cleanup)

const starModels: StarChatModel[] = [
  { id: 'kimi-k3', name: 'Kimi-K3', brandId: 'kimi', brandName: 'Kimi', consumeUnits: 3, isNew: true },
  { id: 'kimi-k2', name: 'Kimi-K2', brandId: 'kimi', brandName: 'Kimi', consumeUnits: 1, tier: 'free' },
  { id: 'kimi-old', name: 'Kimi-Old', brandId: 'kimi', brandName: 'Kimi' },
]

function renderPanel() {
  return render(
    <StarModelPanel
      choices={[{
        providerId: 'star',
        providerName: 'STAR',
        isDefault: true,
        models: starModels.map(model => ({ id: model.id, name: model.name, description: '', context: '' })),
      }]}
      starProviderId="star"
      starModels={starModels}
      brands={[{ id: 'kimi', name: 'Kimi' }]}
      query=""
      isSelected={() => false}
      onPick={vi.fn()}
      height={360}
    />,
  )
}

describe('StarModelPanel', () => {
  // 后台给每个模型设的「每次消耗次数」：一次对话按几次扣，像 3x 这样靠右显示。
  it('shows the per-call multiplier the console set for each model', () => {
    renderPanel()

    const row = (name: string) => screen.getByText(name).closest('[role="button"]') as HTMLElement
    expect(within(row('Kimi-K3')).getByTestId('star-model-units')).toHaveTextContent('3x')
    expect(within(row('Kimi-K2')).getByTestId('star-model-units')).toHaveTextContent('1x')
    // 旧目录缓存里没有这个字段：不显示，而不是显示成 0x。
    expect(within(row('Kimi-Old')).queryByTestId('star-model-units')).toBeNull()
  })

  it('leads the tags with the console NEW mark and free models', () => {
    expect(starModelTags({ id: 'kimi-k3', name: 'Kimi-K3', isNew: true }).map(tag => tag.label)).toEqual(['NEW'])
    expect(starModelTags({ id: 'kimi-k2', name: 'Kimi-K2', tier: 'free' }).map(tag => tag.label)).toEqual(['免费'])
    expect(starModelTags({ id: 'kimi-k2', name: 'Kimi-K2' })).toEqual([])
  })
})
