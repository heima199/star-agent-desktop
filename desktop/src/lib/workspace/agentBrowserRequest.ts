import { workspaceOpen } from './openTarget'

/** `system_notification` subtype the server pushes for the agent's OpenInAppBrowser tool. */
export const OPEN_WORKSPACE_BROWSER_SUBTYPE = 'open_workspace_browser'

const MAX_URL_LENGTH = 4096

/**
 * The server already normalized the address; the renderer still re-checks it so
 * a malformed or hostile payload can never put a non-http(s) page in the guest.
 */
export function parseAgentBrowserUrl(data: unknown): string | null {
  const raw = data && typeof data === 'object' ? (data as { url?: unknown }).url : undefined
  if (typeof raw !== 'string' || raw.length > MAX_URL_LENGTH) return null
  let url: URL
  try { url = new URL(raw) } catch { return null }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (!url.hostname || url.username || url.password) return null
  return url.href
}

/**
 * Open the agent-requested page in the task's workbench browser tab: this shows
 * the right-side panel (if hidden) and navigates a browser tab to the URL. A
 * request for a background task lands in that task without stealing focus.
 */
export function openAgentBrowserRequest(sessionId: string, data: unknown): string | null {
  const url = parseAgentBrowserUrl(data)
  if (!url) return null
  return workspaceOpen.browser(sessionId, url)
}
