import { expect, test } from 'bun:test'
import { handleAppBrowserToolsApi } from '../api/appBrowserTools.js'
import type { ServerMessage } from '../ws/events.js'

function post(body: unknown) {
  return new Request('http://127.0.0.1/api/app-browser-tools', { method: 'POST', body: JSON.stringify(body) })
}

test('pushes an open_workspace_browser notification to the caller session only', async () => {
  const sent: Array<[string, ServerMessage]> = []
  const response = await handleAppBrowserToolsApi(post({ url: 'www.baidu.com' }), 'caller-session', {
    sendToSession: (id, message) => { sent.push([id, message]); return true },
  })
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ opened: true, url: 'https://www.baidu.com/' })
  expect(sent).toEqual([['caller-session', { type: 'system_notification', subtype: 'open_workspace_browser', data: { url: 'https://www.baidu.com/' } }]])
})

test('rejects unsafe urls without notifying the desktop', async () => {
  let calls = 0
  const deps = { sendToSession: () => { calls++; return true } }
  for (const body of [{ url: 'javascript:alert(1)' }, { url: 'file:///etc/passwd' }, {}, ['x']]) {
    const response = await handleAppBrowserToolsApi(post(body), 's', deps)
    expect(response.status).toBe(400)
  }
  expect(calls).toBe(0)
})

test('reports a conflict when no desktop window is connected', async () => {
  const response = await handleAppBrowserToolsApi(post({ url: 'https://a.com' }), 's', { sendToSession: () => false })
  expect(response.status).toBe(409)
  expect(await response.json()).toMatchObject({ error: 'CONFLICT' })
})
