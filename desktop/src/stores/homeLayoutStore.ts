import { create } from 'zustand'

/** Its own key, like the selection-menu placement: "Reset chat appearance" must not clear it. */
export const HOME_LAYOUT_STORAGE_KEY = 'privo-home-layout'

/**
 * Which new-session page the desktop shows. `claude` is the Claude desktop
 * layout (start cards, one-line composer, environment / folder / model footer);
 * `classic` is the earlier PRIVO page (composer toolbar, STAR tray, starter row).
 */
export type HomeLayout = 'claude' | 'classic'

export const DEFAULT_HOME_LAYOUT: HomeLayout = 'claude'

type LayoutStorage = Pick<Storage, 'getItem' | 'setItem'>

export function normalizeHomeLayout(value: unknown): HomeLayout {
  return value === 'classic' ? 'classic' : 'claude'
}

function getLayoutStorage(): LayoutStorage | null {
  try { return globalThis.localStorage ?? null } catch { return null }
}

export function readHomeLayout(storage: LayoutStorage | null = getLayoutStorage()): HomeLayout {
  try {
    return normalizeHomeLayout(storage?.getItem(HOME_LAYOUT_STORAGE_KEY))
  } catch {
    return DEFAULT_HOME_LAYOUT
  }
}

export function persistHomeLayout(layout: HomeLayout, storage: LayoutStorage | null = getLayoutStorage()): void {
  if (!storage) return
  try {
    storage.setItem(HOME_LAYOUT_STORAGE_KEY, normalizeHomeLayout(layout))
  } catch { /* Keep the control usable when storage is unavailable. */ }
}

type HomeLayoutState = {
  layout: HomeLayout
  setLayout: (layout: HomeLayout) => void
}

export const useHomeLayoutStore = create<HomeLayoutState>((set) => ({
  layout: readHomeLayout(),
  setLayout: (layout) => {
    const normalized = normalizeHomeLayout(layout)
    persistHomeLayout(normalized)
    set({ layout: normalized })
  },
}))
