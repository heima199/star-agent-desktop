import { create } from 'zustand'

/**
 * What the user marked on the sidebar's task list: pinned tasks, tasks marked
 * unread, and task groups folded away. Local to this window's storage; none of
 * it touches the session files.
 *
 * Stored as `{ version: 1, pinned, unread, collapsedGroups }`. A missing or
 * unreadable value means nothing was marked yet.
 */
export const SIDEBAR_TASK_MARKS_STORAGE_KEY = 'cc-haha.sidebar.taskMarks'

type StoredMarks = {
  version: 1
  pinned: string[]
  unread: string[]
  collapsedGroups: string[]
}

type SidebarTaskMarksState = {
  pinned: ReadonlySet<string>
  unread: ReadonlySet<string>
  collapsedGroups: ReadonlySet<string>
  togglePinned: (sessionId: string) => void
  setUnread: (sessionId: string, unread: boolean) => void
  toggleGroupCollapsed: (groupId: string) => void
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0) : []
}

export function readSidebarTaskMarks(): Pick<SidebarTaskMarksState, 'pinned' | 'unread' | 'collapsedGroups'> {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_TASK_MARKS_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) as Partial<StoredMarks> : null
    return {
      pinned: new Set(stringList(parsed?.pinned)),
      unread: new Set(stringList(parsed?.unread)),
      collapsedGroups: new Set(stringList(parsed?.collapsedGroups)),
    }
  } catch {
    return { pinned: new Set(), unread: new Set(), collapsedGroups: new Set() }
  }
}

function persist(state: Pick<SidebarTaskMarksState, 'pinned' | 'unread' | 'collapsedGroups'>) {
  const stored: StoredMarks = {
    version: 1,
    pinned: [...state.pinned],
    unread: [...state.unread],
    collapsedGroups: [...state.collapsedGroups],
  }
  try {
    window.localStorage.setItem(SIDEBAR_TASK_MARKS_STORAGE_KEY, JSON.stringify(stored))
  } catch {
    // Storage full or unavailable: the marks still apply for this window.
  }
}

function toggled(set: ReadonlySet<string>, id: string, on?: boolean): Set<string> {
  const next = new Set(set)
  const want = on ?? !next.has(id)
  if (want) next.add(id)
  else next.delete(id)
  return next
}

export const useSidebarTaskMarksStore = create<SidebarTaskMarksState>((set, get) => ({
  ...readSidebarTaskMarks(),
  togglePinned: (sessionId) => {
    set({ pinned: toggled(get().pinned, sessionId) })
    persist(get())
  },
  setUnread: (sessionId, unread) => {
    if (get().unread.has(sessionId) === unread) return
    set({ unread: toggled(get().unread, sessionId, unread) })
    persist(get())
  },
  toggleGroupCollapsed: (groupId) => {
    set({ collapsedGroups: toggled(get().collapsedGroups, groupId) })
    persist(get())
  },
}))
