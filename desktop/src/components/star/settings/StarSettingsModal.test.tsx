import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'

vi.mock('@/pages/star/StarPhonePage', () => ({
  StarPhonePage: () => <div data-testid="remote-control-pane">远程控制面板</div>,
}))
vi.mock('@/pages/settings/ChatAppearanceSettings', () => ({
  ChatAppearanceSettings: () => null,
}))
vi.mock('@/pages/TerminalSettings', () => ({
  TerminalSettings: () => <div data-testid="terminal-pane">终端设置</div>,
}))

import { settingsApi } from '@/api/settings'
import { STAR_OPEN_SETTINGS_EVENT } from '@/lib/starSettingsEvent'
import { useOpenTargetStore } from '@/stores/openTargetStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUIStore, type SettingsTab } from '@/stores/uiStore'
import { ACCENT_STORAGE_KEY, MONO_ACCENT } from '@/theme/accent'
import { StarSettingsHost } from './StarSettingsModal'

function openSettings() {
  render(<StarSettingsHost />)
  act(() => {
    window.dispatchEvent(new Event(STAR_OPEN_SETTINGS_EVENT))
  })
  return screen.getByRole('dialog', { name: '设置' })
}

describe('StarSettingsHost', () => {
  beforeEach(() => {
    useUIStore.setState({ pendingSettingsTab: null, theme: 'white' })
    useUIStore.getState().setAccent(MONO_ACCENT)
  })

  afterEach(() => {
    useUIStore.getState().setAccent(MONO_ACCENT)
    window.localStorage.removeItem(ACCENT_STORAGE_KEY)
  })

  // 远程控制 left the sidebar; it is the first tab of 设备连接 now.
  it('shows 远程控制 as the first 设备连接 tab', async () => {
    const dialog = openSettings()

    fireEvent.click(within(dialog).getByRole('button', { name: '设备连接' }))

    const tabs = ['远程控制', '手机访问', '电脑操控'].map((name) => within(dialog).getByRole('button', { name }))
    expect(tabs[0]!.compareDocumentPosition(tabs[1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(await within(dialog).findByTestId('remote-control-pane')).toBeInTheDocument()
  })

  it('switches the theme color in one click and back to black and white', () => {
    const dialog = openSettings()
    fireEvent.click(within(dialog).getByRole('button', { name: '外观' }))

    const picker = within(dialog).getByRole('radiogroup', { name: '主题色' })
    const root = document.documentElement
    expect(within(picker).getByRole('radio', { name: '黑白' })).toHaveAttribute('aria-checked', 'true')
    expect(root.style.getPropertyValue('--cc-ac')).toBe('')

    fireEvent.click(within(picker).getByRole('radio', { name: '赤陶' }))
    expect(useUIStore.getState().accent).toBe('#D07B52')
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#D07B52')
    expect(root.style.getPropertyValue('--cc-ac')).not.toBe('')
    expect(within(picker).getByRole('radio', { name: '赤陶' })).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(within(picker).getByRole('radio', { name: '黑白' }))
    expect(useUIStore.getState().accent).toBe(MONO_ACCENT)
    expect(root.style.getPropertyValue('--cc-ac')).toBe('')
  })

  it('takes any custom color from the picker', () => {
    const dialog = openSettings()
    fireEvent.click(within(dialog).getByRole('button', { name: '外观' }))

    fireEvent.change(within(dialog).getByLabelText('自定义主题色'), { target: { value: '#123abc' } })

    expect(useUIStore.getState().accent).toBe('#123ABC')
    expect(document.documentElement.style.getPropertyValue('--cc-ac')).not.toBe('')
    const picker = within(dialog).getByRole('radiogroup', { name: '主题色' })
    for (const radio of within(picker).getAllByRole('radio')) {
      expect(radio).toHaveAttribute('aria-checked', 'false')
    }
  })

  // 钩子 edits `hooks` in the user settings, which the server merges one key
  // deep: every write carries the whole object, entries it cannot show included.
  it('lists, adds, removes and pauses hooks, always writing the whole hooks object', async () => {
    const promptHook = { type: 'prompt', prompt: 'Check the reply' }
    const formatter = { matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'npx prettier --write .', timeout: 30 }] }
    const getUser = vi.spyOn(settingsApi, 'getUser').mockResolvedValue({ hooks: { PostToolUse: [formatter], Stop: [{ hooks: [promptHook] }] } })
    const updateUser = vi.spyOn(settingsApi, 'updateUser').mockResolvedValue({ ok: true })
    try {
      const dialog = openSettings()
      fireEvent.click(within(dialog).getByRole('button', { name: '运行环境' }))
      fireEvent.click(within(dialog).getByRole('button', { name: '钩子' }))

      expect(await within(dialog).findByText('npx prettier --write .（超时 30 秒）')).toBeInTheDocument()
      expect(within(dialog).getByText('工具调用后 · Edit|Write')).toBeInTheDocument()
      expect(within(dialog).getByText('prompt：Check the reply')).toBeInTheDocument()

      fireEvent.change(within(dialog).getByLabelText('匹配'), { target: { value: 'Bash' } })
      fireEvent.change(within(dialog).getByLabelText('命令'), { target: { value: 'echo checked' } })
      fireEvent.click(within(dialog).getByRole('button', { name: '添加钩子' }))
      const added = { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo checked' }] }
      await vi.waitFor(() => expect(updateUser).toHaveBeenLastCalledWith({ hooks: { PostToolUse: [formatter], Stop: [{ hooks: [promptHook] }], PreToolUse: [added] } }))
      expect(await within(dialog).findByText('工具调用前 · Bash')).toBeInTheDocument()

      fireEvent.click(within(dialog).getByRole('button', { name: '删除钩子：npx prettier --write .' }))
      await vi.waitFor(() => expect(updateUser).toHaveBeenLastCalledWith({ hooks: { Stop: [{ hooks: [promptHook] }], PreToolUse: [added] } }))
      await vi.waitFor(() => expect(within(dialog).queryByText('工具调用后 · Edit|Write')).not.toBeInTheDocument())

      fireEvent.click(within(dialog).getByRole('switch', { name: '暂停全部钩子' }))
      await vi.waitFor(() => expect(updateUser).toHaveBeenLastCalledWith({ disableAllHooks: true }))
    } finally {
      getUser.mockRestore()
      updateUser.mockRestore()
    }
  })

  // 运行环境 gathers the shell, the proxy and the hooks; 应用管理 keeps only
  // what the agent can use (插件 / 技能 / MCP).
  it('groups 终端, 网络 and 钩子 under 运行环境 and saves a manual proxy only with a valid address', async () => {
    const network = { aiRequestTimeoutMs: 1_800_000, proxy: { mode: 'system' as const, url: '' } }
    const setNetwork = vi.fn().mockResolvedValue(undefined)
    const previous = useSettingsStore.getState()
    useSettingsStore.setState({ network, setNetwork })
    try {
      const dialog = openSettings()
      fireEvent.click(within(dialog).getByRole('button', { name: '应用管理' }))
      expect(within(dialog).queryByRole('button', { name: '钩子' })).not.toBeInTheDocument()
      expect(within(dialog).queryByRole('button', { name: '终端' })).not.toBeInTheDocument()

      fireEvent.click(within(dialog).getByRole('button', { name: '运行环境' }))
      const tabs = ['终端', '网络', '钩子'].map(name => within(dialog).getByRole('button', { name }))
      expect(tabs[0]!.compareDocumentPosition(tabs[1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(tabs[1]!.compareDocumentPosition(tabs[2]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

      fireEvent.click(tabs[1]!)
      fireEvent.change(within(dialog).getByRole('combobox', { name: '网络代理' }), { target: { value: 'manual' } })
      expect(setNetwork).not.toHaveBeenCalled()
      const address = within(dialog).getByRole('textbox', { name: '代理地址' })
      fireEvent.change(address, { target: { value: '127.0.0.1:7890' } })
      fireEvent.blur(address)
      expect(within(dialog).getByRole('alert')).toHaveTextContent('代理地址需以 http:// 或 https:// 开头')
      expect(setNetwork).not.toHaveBeenCalled()
      // Back to the saved mode: nothing to save.
      fireEvent.change(within(dialog).getByRole('combobox', { name: '网络代理' }), { target: { value: 'system' } })
      fireEvent.change(within(dialog).getByRole('combobox', { name: '网络代理' }), { target: { value: 'manual' } })
      expect(setNetwork).not.toHaveBeenCalled()

      const retyped = within(dialog).getByRole('textbox', { name: '代理地址' })
      fireEvent.change(retyped, { target: { value: ' http://127.0.0.1:7890 ' } })
      fireEvent.keyDown(retyped, { key: 'Enter' })
      expect(setNetwork).toHaveBeenLastCalledWith({ ...network, proxy: { mode: 'manual', url: 'http://127.0.0.1:7890' } })

      fireEvent.change(within(dialog).getByRole('combobox', { name: '网络代理' }), { target: { value: 'direct' } })
      expect(setNetwork).toHaveBeenLastCalledWith({ ...network, proxy: { mode: 'direct', url: '' } })
    } finally {
      useSettingsStore.setState({ network: previous.network, setNetwork: previous.setNetwork })
    }
  })

  it('opens the old terminal settings tab inside 运行环境', async () => {
    useUIStore.setState({ pendingSettingsTab: 'terminal' })
    const dialog = openSettings()
    expect(within(dialog).getByRole('button', { name: '运行环境' })).toHaveAttribute('aria-current', 'page')
    expect(await within(dialog).findByTestId('terminal-pane')).toBeInTheDocument()
  })

  // 语音输入是「个性化」分组下唯一的一项；它移除后整个分组随之去掉，不留空分类。
  it('no longer lists 个性化 or 语音输入, and the 功能 group starts with 记忆与进化', () => {
    const dialog = openSettings()

    expect(within(dialog).queryByRole('button', { name: '个性化' })).not.toBeInTheDocument()
    expect(within(dialog).queryByText('语音输入')).not.toBeInTheDocument()
    const features = within(dialog).getByText('功能').parentElement!
    expect(within(features).getAllByRole('button')[0]).toHaveTextContent('记忆与进化')
  })

  it('falls back to 通用 when a stale request still asks for the removed voice tab', () => {
    // 旧版本留在内存里的跳转请求：类型上已没有 'voice'，运行时仍要落到默认分类而不是空白页。
    useUIStore.setState({ pendingSettingsTab: 'voice' as unknown as SettingsTab })
    const dialog = openSettings()

    expect(within(dialog).getByRole('button', { name: '通用' })).toHaveAttribute('aria-current', 'page')
    expect(useUIStore.getState().pendingSettingsTab).toBeNull()
  })

  // 存储与保留 opened the whole settings page it borrows its sections from: theme,
  // language and agent settings first, the storage sections at the very bottom.
  it('shows only the storage sections under 数据管理 → 存储与保留, and the whole page under 更多设置', async () => {
    // What the page asks the local server for when it mounts.
    const settings = useSettingsStore.getState()
    const targets = useOpenTargetStore.getState()
    useSettingsStore.setState({ fetchOutputStyles: async () => {}, fetchAppMode: async () => {} })
    useOpenTargetStore.setState({ ensureTargets: async () => {} })
    // The page is the largest lazy chunk of the card: in a full run on a busy
    // machine its first import took longer than the default second.
    const loaded = { timeout: 15_000 }
    try {
      const dialog = openSettings()
      fireEvent.click(within(dialog).getByRole('button', { name: '数据管理' }))
      fireEvent.click(within(dialog).getByRole('button', { name: '存储与保留' }))

      expect(await within(dialog).findByRole('heading', { level: 2, name: '存储与保留' }, loaded)).toBeInTheDocument()
      expect(within(dialog).getByText(/^agent trace$/i)).toBeInTheDocument()
      expect(within(dialog).queryByRole('heading', { level: 2, name: /^(通用|General)$/ })).not.toBeInTheDocument()
      expect(within(dialog).queryByText(/^(语言|Language)$/)).not.toBeInTheDocument()

      fireEvent.click(within(dialog).getByRole('button', { name: '通用' }))
      fireEvent.click(within(dialog).getByRole('button', { name: /^更多设置/ }))
      expect(await within(dialog).findByRole('heading', { level: 2, name: /^(通用|General)$/ }, loaded)).toBeInTheDocument()
      expect(within(dialog).getByText(/^agent trace$/i)).toBeInTheDocument()
      expect(within(dialog).queryByRole('heading', { level: 2, name: '存储与保留' })).not.toBeInTheDocument()
    } finally {
      // Unmounted first: handed the real loaders back, the page would call them.
      cleanup()
      useSettingsStore.setState({ fetchOutputStyles: settings.fetchOutputStyles, fetchAppMode: settings.fetchAppMode })
      useOpenTargetStore.setState({ ensureTargets: targets.ensureTargets })
    }
  }, 40_000)

  // With the focus left in the composer behind the card, typed text kept going
  // there and Escape did nothing: the composer handles that key first.
  it('takes the focus while it is open, closes on Escape and gives the focus back', () => {
    const composer = document.createElement('textarea')
    document.body.appendChild(composer)
    composer.focus()
    try {
      const dialog = openSettings()
      expect(dialog).toHaveFocus()

      fireEvent.keyDown(dialog, { key: 'Escape' })

      expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument()
      expect(composer).toHaveFocus()
    } finally {
      composer.remove()
    }
  })

  // 意见反馈 opens above the card and closes on Escape too, on a listener that
  // runs before the card's. The card found itself alone by then and closed as well.
  it('stays open when Escape closes a dialog above it, and closes on the next press', () => {
    openSettings()
    const above = document.createElement('div')
    above.setAttribute('role', 'dialog')
    document.body.appendChild(above)
    const closeAbove = (event: KeyboardEvent) => {
      if (event.key === 'Escape') above.remove()
    }
    document.addEventListener('keydown', closeAbove)
    try {
      fireEvent.keyDown(above, { key: 'Escape' })
      expect(above).not.toBeInTheDocument()
      expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument()

      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument()
    } finally {
      document.removeEventListener('keydown', closeAbove)
      above.remove()
    }
  })
})
