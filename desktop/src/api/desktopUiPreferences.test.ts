import { afterEach, describe, expect, it, vi } from 'vitest'
import { getDefaultBaseUrl, setAuthToken, setBaseUrl } from './client'
import { desktopUiPreferencesApi, getProfileAvatarUrl, type SidebarProjectPreferences } from './desktopUiPreferences'

const preferences = {
  schemaVersion: 3,
  projectDisplayNames: {},
  profile: {
    displayName: '',
    subtitle: 'github.com/octo-org/octo-repo',
    avatarFile: null,
    avatarUpdatedAt: null,
  },
  sidebar: {
    projectOrder: [],
    pinnedProjects: [],
    hiddenProjects: [],
    projectOrganization: 'recentProject',
    projectSortBy: 'updatedAt',
  },
}

describe('desktopUiPreferencesApi', () => {
  afterEach(() => {
    setAuthToken(null)
    setBaseUrl(getDefaultBaseUrl())
    vi.restoreAllMocks()
  })

  it('reads preferences saved before the desktop pet was removed without losing any other field', async () => {
    // 桌宠移除前写下的偏好文件：服务端原样返回，里面仍带着 pet 字段。
    // 客户端必须照常解析、其他字段一个不丢；pet 只是被忽略，也不再有读写它的入口。
    setBaseUrl('http://127.0.0.1:49237')
    const legacyPreferences = {
      ...preferences,
      projectDisplayNames: { '/workspace/project': 'Project alias' },
      pet: {
        enabled: true,
        selectedPetId: 'custom:orbit-fox',
        size: 176,
        showTaskPanel: true,
        collapsed: false,
        motionEnabled: false,
        lastSessionId: 'session-42',
      },
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ exists: true, preferences: legacyPreferences }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }))

    const result = await desktopUiPreferencesApi.getPreferences()

    expect(result.exists).toBe(true)
    expect(result.preferences).toMatchObject({
      schemaVersion: preferences.schemaVersion,
      sidebar: preferences.sidebar,
      profile: preferences.profile,
      projectDisplayNames: { '/workspace/project': 'Project alias' },
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:49237/api/desktop-ui/preferences',
      expect.objectContaining({ method: 'GET' }),
    )
    expect('getPetPreferences' in desktopUiPreferencesApi).toBe(false)
    expect('updatePetPreferences' in desktopUiPreferencesApi).toBe(false)
  })

  it('reads preferences saved before voice input was removed without losing any other field', async () => {
    // 语音输入移除前写下的偏好文件：服务端把 voiceInput 当未知字段原样返回。
    // 客户端照常解析、其他字段一个不丢；voiceInput 只是被忽略，侧边栏更新也不会替它补默认值。
    setBaseUrl('http://127.0.0.1:49237')
    const legacyPreferences = {
      ...preferences,
      schemaVersion: 6,
      projectDisplayNames: { '/workspace/project': 'Project alias' },
      voiceInput: { enabled: true, providerId: 'sensevoice-local', language: 'zh', downloadSource: 'mirror' },
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ exists: true, preferences: legacyPreferences }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, preferences: legacyPreferences }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }))

    const result = await desktopUiPreferencesApi.getPreferences()
    const sidebar: SidebarProjectPreferences = { ...preferences.sidebar, projectOrganization: 'recentProject', projectSortBy: 'updatedAt' }
    await desktopUiPreferencesApi.updateSidebarPreferences(sidebar)

    expect(result.exists).toBe(true)
    expect(result.preferences).toMatchObject({
      schemaVersion: 6,
      sidebar: preferences.sidebar,
      profile: preferences.profile,
      projectDisplayNames: { '/workspace/project': 'Project alias' },
    })
    // 写回的只有侧边栏这一段，客户端不会把 voiceInput 带回服务端。
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://127.0.0.1:49237/api/desktop-ui/preferences/sidebar',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify(sidebar) }),
    )
    expect(Object.keys(desktopUiPreferencesApi).some(name => /voice/i.test(name))).toBe(false)
  })

  it('updates project display names and sends null to reset one', async () => {
    setBaseUrl('http://127.0.0.1:49237')
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        projectKey: '/workspace/apps/../project',
        displayName: 'Project alias',
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        projectKey: '/workspace/apps/../project',
        displayName: null,
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }))

    await expect(desktopUiPreferencesApi.updateProjectDisplayName(
      '/workspace/apps/../project',
      'Project alias',
    )).resolves.toEqual({
      ok: true,
      projectKey: '/workspace/apps/../project',
      displayName: 'Project alias',
    })
    await expect(desktopUiPreferencesApi.updateProjectDisplayName(
      '/workspace/apps/../project',
      null,
    )).resolves.toEqual({
      ok: true,
      projectKey: '/workspace/apps/../project',
      displayName: null,
    })

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'http://127.0.0.1:49237/api/desktop-ui/preferences/project-display-name',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ projectKey: '/workspace/apps/../project', displayName: 'Project alias' }),
      }),
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://127.0.0.1:49237/api/desktop-ui/preferences/project-display-name',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ projectKey: '/workspace/apps/../project', displayName: null }),
      }),
    )
  })

  it('wraps preference reads and profile updates with the configured API base URL', async () => {
    setBaseUrl('http://127.0.0.1:49237')
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ exists: true, preferences }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, preferences }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, preferences }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }))

    await expect(desktopUiPreferencesApi.getPreferences()).resolves.toEqual({ exists: true, preferences })
    await expect(desktopUiPreferencesApi.updateProfilePreferences({
      displayName: 'Local Captain',
      subtitle: 'local.example',
    })).resolves.toEqual({
      ok: true,
      preferences,
    })
    await expect(desktopUiPreferencesApi.deleteProfileAvatar()).resolves.toEqual({ ok: true, preferences })

    expect(fetchMock).toHaveBeenNthCalledWith(1, 'http://127.0.0.1:49237/api/desktop-ui/preferences', expect.objectContaining({
      method: 'GET',
    }))
    expect(fetchMock).toHaveBeenNthCalledWith(2, 'http://127.0.0.1:49237/api/desktop-ui/preferences/profile', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ displayName: 'Local Captain', subtitle: 'local.example' }),
    }))
    expect(fetchMock).toHaveBeenNthCalledWith(3, 'http://127.0.0.1:49237/api/desktop-ui/preferences/profile/avatar', expect.objectContaining({
      method: 'DELETE',
    }))
  })

  it('uploads profile avatars with the file content type and auth token', async () => {
    setBaseUrl('http://127.0.0.1:49237')
    setAuthToken('h5_avatar_token')
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, preferences }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }))

    const file = new File([new Uint8Array([137, 80, 78, 71])], 'avatar.png', { type: 'image/png' })
    await expect(desktopUiPreferencesApi.uploadProfileAvatar(file)).resolves.toEqual({ ok: true, preferences })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('http://127.0.0.1:49237/api/desktop-ui/preferences/profile/avatar')
    expect(init).toMatchObject({
      method: 'PUT',
      headers: {
        'Content-Type': 'image/png',
        Authorization: 'Bearer h5_avatar_token',
      },
      body: file,
    })
  })

  it('surfaces avatar upload API errors and builds cache-busted avatar URLs', async () => {
    setBaseUrl('http://127.0.0.1:49237')
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Too large' }), {
      status: 413,
      headers: { 'Content-Type': 'application/json' },
    }))

    const file = new File(['bad'], 'avatar.bin', { type: '' })
    await expect(desktopUiPreferencesApi.uploadProfileAvatar(file)).rejects.toThrow('Too large')

    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
      },
      body: file,
    })
    expect(getProfileAvatarUrl('2026-05-30T15:37:51.649Z')).toBe(
      'http://127.0.0.1:49237/api/desktop-ui/preferences/profile/avatar?v=2026-05-30T15%3A37%3A51.649Z',
    )
    expect(getProfileAvatarUrl(null)).toBe('http://127.0.0.1:49237/api/desktop-ui/preferences/profile/avatar')
  })
})
