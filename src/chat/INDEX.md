# src/chat

## PURPOSE

The chat panel: one Obsidian leaf holding several conversations behind a tab
strip. `ChatView.tsx` and `components.tsx` are shells — DOM, React and the
clock — and every rule they obey lives in a pure module beside them with its own
test. The shells are manual-test only, so a decision left inside one is a
decision nothing checks.

## KEY ABSTRACTIONS

- `history.json` (`history.ts`, loaded and written by `main.ts`) is the **only
  copy** of every conversation, open or closed: title, transcript, project,
  model. A panel's `workspace.json` state is `panelState` — keys and the active
  key, nothing else. So a field added to `ChatSession` or `TranscriptItem` ships
  to history.json, and a field removed has to keep being tolerated on the way
  back.
- `ChatView.commit` is the one way a strip change is saved: it records every
  session object new to the strip into the history. A bare `this.list = …`
  is in memory only until the next `commit` (the `onEnd` repair relies on the
  `dispatch` right after it).
- The history list is derived, never stored: `historyRows` subtracts
  `plugin.openKeys()`, which reads every chat leaf's saved state, so a panel
  not yet loaded still hides its tabs. Computing open keys from loaded
  `ChatView`s would list a deferred panel's conversations as closed.
- `restorePanel` and `restoreHistory` are the only migration points; they carry
  the inline-sessions panel save, the one-session-per-leaf save before it, and
  history rows written when it held only closed tabs (`{ id, closedAt }`).
  `restoreItem` repairs each transcript row. Anything new must default there
  rather than trusting the stored row.
- `advance` (`queue.ts`) is the single entry point for sending, for a turn
  ending, and for a dead session coming back. Calling it from a fourth place is
  how a late message jumps the line.

## RESOURCE LIFECYCLE

One `Runtime` per conversation key, holding the SDK handle, the pending-approval
responders and the queue's hold timer. `disposeRuntime` must run when a
conversation is closed, replaced by a reopened one, **or rebound to another
graph** — see `src/agent`.

## INVARIANTS & GOTCHAS

- Keys must be unique across all panels, because they key one shared store;
  the shell mints UUIDs. Migration keys a started conversation by its Claude
  `sessionId`, so migrating the same save twice records it once — and
  `openKeysOf` reads an unmigrated save under those same keys. Change one and
  the other must follow.
- "Started" (`history.ts`) means `items` is non-empty. A never-started session
  lives in the store only while a panel shows it: `release` drops it on close
  and `dropUnstarted` at `onLayoutReady` drops leftovers.
- `commit` does not render when it wrote the history: the `onHistory`
  listener repaints every panel. A path that changes the strip without calling
  `setHistory` must render itself.
- When history.json can neither be read nor moved aside, `historyFrozen` stops
  all saving — open tabs included, since workspace.json no longer holds them.
- The panel repaints on `layout-change`, `file-open`, `active-leaf-change` and
  any history change, but a vault change repaints it **only when the
  open-question count of the note in front of you moved**
  (`refreshNoteContext`). Anything new drawn from note content will look stale
  until it is added to that check.
- The context ring's fill lives on the `Runtime`, never saved. It is asked for
  after each turn's result, so a reloaded tab shows no ring until its first
  turn ends. A reply that arrives after the handle was replaced is dropped.
- The model and effort pickers are `ControlMenu` popovers, not native selects:
  Obsidian can't theme a native select's popup. The mindmap's selects are still
  native.

## DEPENDENCIES

`src/agent` for `EffortLevel`, the session handle and `complete` (the tab-name
wand). `src/graph` for `baseName`. `src/open-questions` for the count
`visiblePresets` gates on. The model picker's labels arrive as a prop
(`plugin.modelLabels`), so `components.tsx` imports nothing that reaches
Obsidian's runtime.
