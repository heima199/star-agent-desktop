import { afterEach, expect, test } from 'bun:test'
import { AppBrowserTool } from './AppBrowserTool.js'
import { normalizeAppBrowserUrl } from './url.js'

const names = ['CC_HAHA_DESKTOP_SERVER_URL', 'CC_HAHA_SESSION_COLLABORATION_TOKEN', 'CC_HAHA_SESSION_ID'] as const
const original = names.map(name => process.env[name])
afterEach(() => {
  names.forEach((name, i) => { if (original[i] === undefined) delete process.env[name]; else process.env[name] = original[i] })
})
function configure(url: string) {
  process.env.CC_HAHA_DESKTOP_SERVER_URL = url
  process.env.CC_HAHA_SESSION_COLLABORATION_TOKEN = 'fixture-token'
  process.env.CC_HAHA_SESSION_ID = 'fixture-session'
}

test('is only enabled inside desktop conversations with a loopback bridge', () => {
  names.forEach(name => delete process.env[name])
  expect(AppBrowserTool.isEnabled()).toBe(false)
  configure('http://127.0.0.1:12345')
  expect(AppBrowserTool.isEnabled()).toBe(true)
  configure('https://example.com')
  expect(AppBrowserTool.isEnabled()).toBe(false)
})

test('normalizes bare hosts and rejects non-http schemes or credentials', () => {
  expect(normalizeAppBrowserUrl('www.baidu.com')).toBe('https://www.baidu.com/')
  expect(normalizeAppBrowserUrl(' https://www.baidu.com/s?wd=1 ')).toBe('https://www.baidu.com/s?wd=1')
  expect(normalizeAppBrowserUrl('localhost:5173/app')).toBe('http://localhost:5173/app')
  expect(normalizeAppBrowserUrl('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000/')
  for (const bad of ['', 'javascript:alert(1)', 'file:///C:/Windows/win.ini', 'data:text/html,hi', 'mailto:a@b.c', 'https://user:pw@example.com', 'ftp://example.com', `https://a.com/${'x'.repeat(5000)}`]) {
    expect(normalizeAppBrowserUrl(bad)).toBeNull()
  }
})

test('description steers built-in browser requests away from the system browser', async () => {
  const prompt = await AppBrowserTool.prompt({} as never)
  expect(prompt).toContain('内置浏览器')
  expect(prompt).toContain('cmd /c start')
  expect(AppBrowserTool.alwaysLoad).toBe(true)
  expect(AppBrowserTool.isReadOnly({ url: 'https://a.com' })).toBe(false)
  expect((await AppBrowserTool.validateInput!({ url: 'javascript:alert(1)' }, {} as never)).result).toBe(false)
  expect((await AppBrowserTool.validateInput!({ url: 'www.baidu.com' }, {} as never)).result).toBe(true)
})

test('posts the normalized url to the authenticated desktop bridge', async () => {
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
    expect(new URL(req.url).pathname).toBe('/api/app-browser-tools')
    expect(req.headers.get('authorization')).toBe('Bearer fixture-token')
    expect(req.headers.get('x-session-id')).toBe('fixture-session')
    const body = await req.json() as { url: string }
    expect(body).toEqual({ url: 'https://www.baidu.com/' })
    return Response.json({ schemaVersion: 1, kind: 'app_browser_open', opened: true, url: body.url })
  } })
  try {
    configure(server.url.origin)
    const result = await AppBrowserTool.call({ url: 'www.baidu.com' }, { abortController: new AbortController() } as never)
    expect(result.data).toMatchObject({ opened: true, url: 'https://www.baidu.com/' })
    const block = AppBrowserTool.mapToolResultToToolResultBlockParam(result.data, 'call-1')
    expect(block.content).toContain('https://www.baidu.com/')
  } finally { server.stop(true) }
})

test('surfaces only expected bridge errors', async () => {
  let status = 409
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch() {
    return status === 409
      ? Response.json({ error: 'CONFLICT', message: 'No desktop window is showing this conversation' }, { status })
      : new Response('private diagnostics', { status })
  } })
  try {
    configure(server.url.origin)
    const ctx = { abortController: new AbortController() } as never
    await expect(AppBrowserTool.call({ url: 'https://a.com' }, ctx)).rejects.toThrow('No desktop window is showing this conversation')
    status = 500
    const error = await AppBrowserTool.call({ url: 'https://a.com' }, ctx).catch(e => e as Error)
    expect(error.message).toBe('OpenInAppBrowser failed (500)')
  } finally { server.stop(true) }
})
