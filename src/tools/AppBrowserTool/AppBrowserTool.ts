import { z } from 'zod/v4'
import { buildTool } from '../../Tool.js'
import { getSessionBridgeConfig, isSessionBridgeAvailable } from '../SessionCollaborationTool/bridge.js'
import { APP_BROWSER_URL_MAX_LENGTH, normalizeAppBrowserUrl } from './url.js'

export const APP_BROWSER_TOOL_NAME = 'OpenInAppBrowser'

const description = `Open a web page in this desktop app's built-in browser (the 浏览器 tab of the right-side workspace panel) and show it to the user.
Use this whenever the user asks to open a website or URL inside the app: "内置浏览器打开…", "在软件里/应用内打开网页", "用自带浏览器打开", "open … in the built-in/in-app browser", or simply asks to open/visit/show a web page while chatting in the desktop app.
Prefer this over Bash/PowerShell \`start\`/\`open\`/\`xdg-open\`, \`cmd /c start\`, or computer use, which open the system browser instead. Only use the system browser when the user explicitly asks for it (e.g. "系统浏览器", "Chrome", "Edge").
Pass a full http(s) URL or a bare host such as www.baidu.com. The tool only opens and navigates the page; it does not return the page content (use WebFetch to read a page).`

const inputSchema = z.strictObject({
  url: z.string().min(1).max(APP_BROWSER_URL_MAX_LENGTH).describe('http(s) URL or bare host to open, e.g. https://www.baidu.com'),
})

async function callAppBrowserBridge(url: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
  const config = getSessionBridgeConfig()
  if (!config) throw new Error(`${APP_BROWSER_TOOL_NAME} is only available in desktop conversations`)
  const response = await fetch(`${config.endpoint}/api/app-browser-tools`, {
    method: 'POST', redirect: 'error',
    headers: { Authorization: `Bearer ${config.token}`, 'X-Session-Id': config.sessionId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    const expected = ['BAD_REQUEST', 'CONFLICT'].includes(error?.error)
    const detail = expected && typeof error.message === 'string' ? `: ${error.message.slice(0, 1000)}` : ''
    throw new Error(`${APP_BROWSER_TOOL_NAME} failed (${response.status})${detail}`)
  }
  const result: unknown = await response.json()
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error(`Invalid ${APP_BROWSER_TOOL_NAME} response`)
  return result as Record<string, unknown>
}

export const AppBrowserTool = buildTool({
  name: APP_BROWSER_TOOL_NAME,
  searchHint: 'open url website web page in built-in in-app browser 内置浏览器 打开网页',
  alwaysLoad: true,
  maxResultSizeChars: 2_000,
  inputSchema,
  isEnabled: isSessionBridgeAvailable,
  isConcurrencySafe: () => true,
  // Navigates a persistent browser profile, so it stays behind the normal
  // permission flow instead of being auto-allowed as a read-only tool.
  isReadOnly: () => false,
  toAutoClassifierInput: input => `open in built-in browser: ${input.url}`,
  async description() { return description },
  async prompt() { return description },
  userFacingName() { return APP_BROWSER_TOOL_NAME },
  renderToolUseMessage(input) { return input.url ?? null },
  async validateInput(input) {
    return normalizeAppBrowserUrl(input.url)
      ? { result: true }
      : { result: false, message: 'url must be an http(s) URL or bare host without credentials', errorCode: 1 }
  },
  async call(input, context) {
    const url = normalizeAppBrowserUrl(input.url)
    if (!url) throw new Error('url must be an http(s) URL or bare host without credentials')
    return { data: await callAppBrowserBridge(url, context.abortController.signal) }
  },
  mapToolResultToToolResultBlockParam(data, toolUseId) {
    const url = typeof data.url === 'string' ? data.url : ''
    return { type: 'tool_result' as const, tool_use_id: toolUseId, content: `Opened ${url} in the desktop app's built-in browser panel.` }
  },
})
