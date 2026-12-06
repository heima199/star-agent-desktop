export const APP_BROWSER_URL_MAX_LENGTH = 4096
export const OPEN_WORKSPACE_BROWSER_SUBTYPE = 'open_workspace_browser'

const LOOPBACK_PREFIX = /^(localhost|127\.0\.0\.1|\[::1\])(?=[:/?#]|$)/i

/**
 * Normalize a model-supplied address for the desktop's built-in browser.
 *
 * Bare hosts (`www.baidu.com`, `localhost:5173`) get a scheme; only
 * credential-free http(s) URLs are accepted, so `javascript:`, `file:`,
 * `data:` and other schemes can never reach the guest page.
 */
export function normalizeAppBrowserUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > APP_BROWSER_URL_MAX_LENGTH) return null
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `${LOOPBACK_PREFIX.test(trimmed) ? 'http' : 'https'}://${trimmed}`
  let url: URL
  try { url = new URL(candidate) } catch { return null }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (!url.hostname || url.username || url.password) return null
  const href = url.href
  return href.length > APP_BROWSER_URL_MAX_LENGTH ? null : href
}
