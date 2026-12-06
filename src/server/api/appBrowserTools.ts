import { normalizeAppBrowserUrl, OPEN_WORKSPACE_BROWSER_SUBTYPE } from '../../tools/AppBrowserTool/url.js'
import { ApiError, errorResponse } from '../middleware/errorHandler.js'
import type { ServerMessage } from '../ws/events.js'

type Dependencies = {
  sendToSession: (sessionId: string, message: ServerMessage) => boolean
}

/**
 * Agent-initiated "open this page in the built-in browser".
 *
 * callerSessionId comes exclusively from the host's SDK token authentication,
 * so a conversation can only drive the workspace browser of its own window.
 */
export async function handleAppBrowserToolsApi(req: Request, callerSessionId: string, dependencies?: Dependencies): Promise<Response> {
  try {
    if (req.method !== 'POST') return Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405 })
    const raw: unknown = await req.json().catch(() => { throw ApiError.badRequest('A JSON object is required') })
    const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : null
    const url = typeof input?.url === 'string' ? normalizeAppBrowserUrl(input.url) : null
    if (!url) throw ApiError.badRequest('url must be an http(s) URL or bare host without credentials')
    const deps = dependencies ?? { sendToSession: (await import('../ws/handler.js')).sendToSession }
    const delivered = deps.sendToSession(callerSessionId, {
      type: 'system_notification',
      subtype: OPEN_WORKSPACE_BROWSER_SUBTYPE,
      data: { url },
    })
    if (!delivered) throw ApiError.conflict('No desktop window is showing this conversation, so the built-in browser could not be opened')
    return Response.json({ schemaVersion: 1, kind: 'app_browser_open', opened: true, url })
  } catch (error) { return errorResponse(error) }
}
