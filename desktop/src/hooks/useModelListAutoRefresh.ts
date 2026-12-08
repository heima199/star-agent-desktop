import { useCallback, useEffect, useRef } from 'react'
import { isDocumentVisible } from './useSessionListAutoRefresh'

const MODEL_LIST_AUTO_REFRESH_MS = 5 * 60 * 1000
const MODEL_LIST_FOCUS_REFRESH_MIN_MS = 30 * 1000

/**
 * Keeps the model list fresh while the shell is on screen: on window focus /
 * tab return (throttled) and on a slow timer.
 *
 * The list only ever changed with `fetchAll`, which runs at startup and when a
 * provider is switched or edited. A model added or removed on the server
 * therefore never showed up without a restart. This pulls just the list, so a
 * refresh cannot overwrite settings the user is editing.
 *
 * Returns a function that forces a refresh now.
 */
export function useModelListAutoRefresh(
  refreshModels: () => Promise<void>,
): () => Promise<void> {
  const inFlightRef = useRef<Promise<void> | null>(null)
  const lastStartedAtRef = useRef(0)

  const refresh = useCallback((force = false) => {
    if (inFlightRef.current && !force) return inFlightRef.current

    const now = Date.now()
    if (!force && now - lastStartedAtRef.current < MODEL_LIST_FOCUS_REFRESH_MIN_MS) {
      return Promise.resolve()
    }

    lastStartedAtRef.current = now
    const request = Promise.resolve()
      .then(() => refreshModels())
      .catch(() => undefined)
      .finally(() => {
        if (inFlightRef.current === request) {
          inFlightRef.current = null
        }
      })
    inFlightRef.current = request
    return request
  }, [refreshModels])

  useEffect(() => {
    // The list is already loaded by fetchAll on startup; only refresh on return.
    const refreshIfVisible = () => {
      if (!isDocumentVisible()) return
      void refresh()
    }

    window.addEventListener('focus', refreshIfVisible)
    document.addEventListener('visibilitychange', refreshIfVisible)
    const timer = window.setInterval(() => {
      if (!isDocumentVisible()) return
      void refresh()
    }, MODEL_LIST_AUTO_REFRESH_MS)

    return () => {
      window.removeEventListener('focus', refreshIfVisible)
      document.removeEventListener('visibilitychange', refreshIfVisible)
      window.clearInterval(timer)
    }
  }, [refresh])

  return useCallback(() => refresh(true), [refresh])
}
