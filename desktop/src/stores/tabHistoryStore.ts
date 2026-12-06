import { create } from 'zustand'
import { useTabStore } from './tabStore'

/**
 * Back / forward through the tabs the user had open, like a browser's history
 * (the ‹ › buttons at the top of the sidebar). It follows `activeTabId`; moving
 * through history does not record a new entry, and entries whose tab has since
 * been closed are skipped.
 */
type TabHistoryState = {
  entries: string[]
  index: number
  canGoBack: boolean
  canGoForward: boolean
  back: () => void
  forward: () => void
}

const MAX_ENTRIES = 50
let navigating = false

function openTabIds(): Set<string> {
  return new Set(useTabStore.getState().tabs.map((tab) => tab.sessionId))
}

function flags(entries: string[], index: number) {
  const open = openTabIds()
  return {
    canGoBack: entries.slice(0, index).some((id) => open.has(id)),
    canGoForward: entries.slice(index + 1).some((id) => open.has(id)),
  }
}

export const useTabHistoryStore = create<TabHistoryState>((set, get) => {
  const step = (direction: -1 | 1) => {
    const { entries, index } = get()
    const open = openTabIds()
    for (let next = index + direction; next >= 0 && next < entries.length; next += direction) {
      const id = entries[next]!
      if (!open.has(id)) continue
      navigating = true
      try {
        useTabStore.getState().setActiveTab(id)
      } finally {
        navigating = false
      }
      set({ index: next, ...flags(entries, next) })
      return
    }
  }
  return {
    entries: [],
    index: -1,
    canGoBack: false,
    canGoForward: false,
    back: () => step(-1),
    forward: () => step(1),
  }
})

/** Record a newly active tab (dropping any forward entries), unless it came from back/forward. */
export function recordActiveTab(id: string | null): void {
  if (!id || navigating) return
  const { entries, index } = useTabHistoryStore.getState()
  if (entries[index] === id) return
  const next = [...entries.slice(0, index + 1), id].slice(-MAX_ENTRIES)
  useTabHistoryStore.setState({ entries: next, index: next.length - 1, ...flags(next, next.length - 1) })
}

useTabStore.subscribe((state, previous) => {
  if (state.activeTabId !== previous.activeTabId) recordActiveTab(state.activeTabId)
  else if (state.tabs !== previous.tabs) {
    const { entries, index } = useTabHistoryStore.getState()
    useTabHistoryStore.setState(flags(entries, index))
  }
})
