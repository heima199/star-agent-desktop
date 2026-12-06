import { beforeEach, describe, expect, it, vi } from 'vitest'

type HoistedVi = typeof vi & { hoisted?: <T>(factory: () => T) => T }
if (typeof (vi as HoistedVi).hoisted !== 'function') {
  ;(vi as HoistedVi).hoisted = <T>(factory: () => T) => factory()
}

const mocks = vi.hoisted(() => ({
  destroyTerminalRuntime: vi.fn(),
  releaseWorkspaceBrowserTab: vi.fn(),
}))

vi.mock('../terminalRuntime', () => ({ destroyTerminalRuntime: mocks.destroyTerminalRuntime }))
vi.mock('./browserHost', () => ({ releaseWorkspaceBrowserTab: mocks.releaseWorkspaceBrowserTab }))

import { useTabStore } from '../../stores/tabStore'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import { useChatStore } from '../../stores/chatStore'
import { openAgentBrowserRequest, parseAgentBrowserUrl } from './agentBrowserRequest'

const SESSION = 'session-foreground'

beforeEach(() => {
  useWorkspaceStore.setState({ bySession: {} })
  useTabStore.setState({ tabs: [], activeTabId: SESSION })
})

function browserTabs(sessionId: string) {
  return useWorkspaceStore.getState().getTabs(sessionId, 'side').filter(tab => tab.kind === 'browser')
}

describe('agent browser requests', () => {
  it('opens the side panel on a browser tab navigated to the url', () => {
    const id = openAgentBrowserRequest(SESSION, { url: 'https://www.baidu.com/' })
    const workspace = useWorkspaceStore.getState().getSession(SESSION)
    expect(id).toBeTruthy()
    expect(workspace.layout).toBe('split')
    expect(workspace.activeSideTabId).toBe(id)
    expect(browserTabs(SESSION)).toEqual([expect.objectContaining({ id, url: 'https://www.baidu.com/' })])
  })

  it('ignores payloads that are not credential-free http(s) urls', () => {
    for (const data of [undefined, null, 'https://a.com', { url: 42 }, { url: 'javascript:alert(1)' }, { url: 'file:///C:/x' }, { url: 'https://u:p@a.com' }, { url: 'not a url' }]) {
      expect(parseAgentBrowserUrl(data)).toBeNull()
      expect(openAgentBrowserRequest(SESSION, data)).toBeNull()
    }
    expect(useWorkspaceStore.getState().getTabs(SESSION, 'side')).toHaveLength(0)
  })

  it('is driven by the open_workspace_browser server notification', async () => {
    useChatStore.getState().handleServerMessage(SESSION, {
      type: 'system_notification', subtype: 'open_workspace_browser', data: { url: 'https://www.baidu.com/' },
    })
    await vi.waitFor(() => expect(browserTabs(SESSION)).toHaveLength(1))
    expect(browserTabs(SESSION)[0]).toMatchObject({ url: 'https://www.baidu.com/' })
    expect(useWorkspaceStore.getState().getSession(SESSION).layout).toBe('split')
  })
})
