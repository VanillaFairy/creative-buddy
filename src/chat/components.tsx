import * as React from "react";
import { TranscriptItem, TurnOutcome } from "./transcript";
import { groupActivity, groupTitle, ActivityGroup, ActivityItem } from "./activity-groups";
import { Outgoing, Queued, hasWaiting } from "./queue";
import { draggedHeight, heightBounds, pxLength } from "./composer-size";
import { visiblePresets } from "./presets";
import { anchoredScrollTop, bottomGap } from "./scroll-anchor";
import { coerce, EFFORT_LABELS, EffortLevel, levelsFor } from "../agent/effort";
import type { ContextFill } from "../agent/agent-service";
import { fillPercent, fillTitle, fillTone } from "./context-fill";
import type { HistoryRow } from "./history";
import {
  FolderOffer,
  PICKER_EMPTY,
  PICKER_INDEXING,
  ProjectRow,
  noteCount,
  offerLabel,
  projectRowLabel,
} from "../project-list";

export interface ChatCallbacks {
  /** What you typed, or a preset carrying the name it should be shown under. */
  onSend: (message: Outgoing) => void;
  onModelChange: (model: string) => void;
  onEffortChange: (effort: EffortLevel) => void;
  onApprove: (id: string, allow: boolean, message?: string) => void;
  /** Stop the turn in flight. What is queued behind it still goes out. */
  onInterrupt: () => void;
  /** Take one waiting message back, or put a canceled one back in line. */
  onQueuedCanceled: (index: number, canceled: boolean) => void;
  /** Throw one away for good. Only ever offered on a message that never went out. */
  onQueuedDeleted: (index: number) => void;
  /** Show or hide the preset row. The panel remembers the answer. */
  onPresetsToggle: (open: boolean) => void;
  renderMarkdown: (el: HTMLElement, markdown: string) => void;
}

export interface ChatTab {
  key: string;
  label: string;
  /** Another conversation is bound to the same graph — last write wins. */
  shared: boolean;
  busy: boolean;
  /** The conversation holds something a title could be drawn from. */
  nameable: boolean;
}

/**
 * The panel: one tab strip over one conversation. A tab is a Claude session,
 * so the strip is the only place sessions are made or ended.
 */
export function ChatPanel(props: {
  tabs: ChatTab[];
  active: number;
  onSelectTab: (index: number) => void;
  onCloseTab: (index: number) => void;
  onRenameTab: (key: string, name: string) => void;
  onSuggestTitle: (key: string) => Promise<string | null>;
  history: HistoryRow[];
  onReopen: (id: string) => void;
  onForget: (id: string) => void;
  onNewTab: () => void;
  children: React.ReactNode;
}): React.JSX.Element {
  const [renaming, setRenaming] = React.useState<string | null>(null);
  return (
    <div className="cb-panel">
      <div className="cb-tabs">
        <HistoryMenu rows={props.history} onReopen={props.onReopen} onForget={props.onForget} />
        {/* The tabs scroll, the "+" does not — an action that leaves the panel
            when you open enough conversations is not an action. */}
        <div className="cb-tabs-scroll" role="tablist">
        {props.tabs.map((tab, i) => (
          <div key={tab.key} className={`cb-tab${i === props.active ? " cb-tab-active" : ""}`}>
            {renaming === tab.key ? (
              <TabRename
                label={tab.label}
                suggest={tab.nameable ? () => props.onSuggestTitle(tab.key) : null}
                onDone={(name) => {
                  setRenaming(null);
                  if (name !== null) props.onRenameTab(tab.key, name);
                }}
              />
            ) : (
              <>
                <button
                  className="cb-tab-pick"
                  role="tab"
                  aria-selected={i === props.active}
                  onClick={() => props.onSelectTab(i)}
                >
                  {tab.busy ? <span className="cb-tab-busy" aria-label="working" /> : null}
                  {/* Checked on each hover: the tab's width and its name both change. */}
                  <span
                    className="cb-tab-label"
                    onMouseEnter={(e) => {
                      const el = e.currentTarget;
                      el.title = el.scrollWidth > el.clientWidth ? tab.label : "";
                    }}
                  >
                    {tab.label}
                  </span>
                  {tab.shared ? (
                    <span className="cb-tab-shared" title="Another conversation is bound to this graph — last write wins.">⚠</span>
                  ) : null}
                </button>
                <button
                  className="cb-tab-tool cb-tab-edit"
                  aria-label={`Rename ${tab.label}`}
                  title="Rename"
                  onClick={() => setRenaming(tab.key)}
                >
                  <Glyph name="pencil" />
                </button>
                {/* No close on the last tab: a panel always holds one conversation. */}
                {props.tabs.length > 1 ? (
                  <button className="cb-tab-tool cb-tab-close" aria-label={`Close ${tab.label}`} onClick={() => props.onCloseTab(i)}>
                    ×
                  </button>
                ) : null}
              </>
            )}
          </div>
        ))}
        </div>
        <button className="cb-tab-new" aria-label="New conversation" title="New conversation" onClick={props.onNewTab}>
          +
        </button>
      </div>
      {props.children}
    </div>
  );
}

/**
 * Conversations not open in any panel, newest first. Picking one brings it back as a tab;
 * the cross throws it away for good.
 */
function HistoryMenu(props: {
  rows: HistoryRow[];
  onReopen: (id: string) => void;
  onForget: (id: string) => void;
}): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    // On the document, in capture: deleting a row drops focus to the body, and
    // an open list must not let Escape through to stop a running turn.
    const escape = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  return (
    <div className="cb-history" ref={rootRef}>
      <button
        className="cb-tab-tool cb-history-button"
        aria-label="Closed conversations"
        title="Closed conversations"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Glyph name="history" />
      </button>
      {open ? (
        <div className="cb-history-list" role="list" aria-label="Closed conversations">
          {props.rows.length === 0 ? <div className="cb-history-empty">Tabs you close land here.</div> : null}
          {props.rows.map((row) => (
            <div key={row.id} className="cb-history-row" role="listitem">
              <button
                className="cb-history-pick"
                onClick={() => {
                  setOpen(false);
                  props.onReopen(row.id);
                }}
              >
                <span className="cb-history-label">{row.label}</span>
                <span className="cb-history-detail">
                  {row.project === null ? "" : `${row.project} · `}
                  {new Date(row.usedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                </span>
              </button>
              <button className="cb-tab-tool cb-history-forget" aria-label={`Delete ${row.label}`} title="Delete for good" onClick={() => props.onForget(row.id)}>
                <Glyph name="cross" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Clicking away keeps the name, the way renaming a file in Obsidian does.
 * Nothing is written until a name is kept, so discarding has nothing to undo.
 */
function TabRename(props: {
  label: string;
  /** Null while the conversation holds nothing to name. Resolves null when naming failed. */
  suggest: (() => Promise<string | null>) | null;
  onDone: (name: string | null) => void;
}): React.JSX.Element {
  const [draft, setDraft] = React.useState(props.label);
  const [suggesting, setSuggesting] = React.useState(false);
  // Enter or a button, then the blur as the input unmounts: one edit, one answer.
  const done = React.useRef(false);
  const finish = (name: string | null): void => {
    if (done.current) return;
    done.current = true;
    props.onDone(name);
  };
  // The suggestion only fills the input: the edit stays open for Keep or Discard.
  // One that lands after the edit closed has nowhere to go and is dropped.
  const suggest = (): void => {
    if (props.suggest === null || suggesting) return;
    setSuggesting(true);
    void props.suggest().then((title) => {
      if (done.current) return;
      setSuggesting(false);
      if (title !== null) setDraft(title);
    });
  };
  // Pressing a button would blur the input first, and the blur would keep the
  // name before Discard ever got its click.
  const keepFocus = (e: React.MouseEvent): void => e.preventDefault();
  return (
    <>
      <input
        className="cb-tab-input"
        aria-label="Conversation name"
        autoFocus
        value={draft}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finish(draft)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            finish(draft);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            finish(null);
          }
        }}
      />
      {props.suggest === null ? null : (
        <button
          className="cb-tab-tool"
          aria-label={suggesting ? "Suggesting a name" : "Suggest a name"}
          title={suggesting ? "Suggesting…" : "Suggest a name"}
          onMouseDown={keepFocus}
          onClick={suggest}
        >
          <Glyph name={suggesting ? "spinner" : "wand"} />
        </button>
      )}
      <button className="cb-tab-tool" aria-label="Keep name" title="Keep (Enter)" onMouseDown={keepFocus} onClick={() => finish(draft)}>
        <Glyph name="check" />
      </button>
      <button className="cb-tab-tool" aria-label="Discard" title="Discard (Escape)" onMouseDown={keepFocus} onClick={() => finish(null)}>
        <Glyph name="cross" />
      </button>
    </>
  );
}

const GLYPHS = {
  pencil: [
    "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
    "m15 5 4 4",
  ],
  check: ["M20 6 9 17l-5-5"],
  wand: [
    "m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72",
    "m14 7 3 3",
    "M5 6v4",
    "M19 14v4",
    "M10 2v2",
    "M7 8H3",
    "M21 16h-4",
    "M11 3H9",
  ],
  spinner: ["M21 12a9 9 0 1 1-6.219-8.56"],
  cross: ["M18 6 6 18", "m6 6 12 12"],
  history: ["M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5", "M12 7v5l4 2"],
};

function Glyph(props: { name: keyof typeof GLYPHS }): React.JSX.Element {
  return (
    <svg className={`cb-glyph cb-glyph-${props.name}`} viewBox="0 0 24 24" aria-hidden="true">
      {GLYPHS[props.name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export function ChatSurface(props: {
  model: string;
  /** Picker options: family alias → label naming the version it runs. */
  modelLabels: Record<string, string>;
  /** The conversation's preference; the header shows what the model will honour. */
  effort: EffortLevel;
  /** Null until this process has finished a turn and been asked. */
  context: ContextFill | null;
  busy: boolean;
  status: string | null;
  items: TranscriptItem[];
  queued: Queued[];
  presetsOpen: boolean;
  /** What the note in front of you still owes. Zero hides the note preset. */
  openQuestions: number;
  callbacks: ChatCallbacks;
}): React.JSX.Element {
  const { callbacks } = props;
  const effort = coerce(props.model, props.effort);
  const [draft, setDraft] = React.useState("");
  const listRef = React.useRef<HTMLDivElement>(null);
  const boxRef = React.useRef<HTMLTextAreaElement>(null);
  // null until you drag the grip, so min-height governs the resting size and
  // the CSS stays in charge of what "three lines" means.
  const [boxHeight, setBoxHeight] = React.useState<number | null>(null);
  // What the agent is spending on your behalf right now — the turn itself, and
  // nothing else. A stop is about this turn only, and a message still waiting
  // has cost nothing yet, so there is nothing there to stop: you bin it.
  const running = props.busy;
  // How much transcript sat below the fold when a resize began. See
  // scroll-anchor.ts for why that is the number worth holding.
  const anchorRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    const list = listRef.current;
    if (list !== null) list.scrollTo({ top: list.scrollHeight });
  }, [props.items]);

  // Layout, not effect: this runs once the new height is in the DOM but before
  // the frame is painted, so the transcript is never drawn in the wrong place
  // and corrected afterwards — which is the lurch it exists to prevent.
  React.useLayoutEffect(() => {
    const list = listRef.current;
    const gap = anchorRef.current;
    if (list !== null && gap !== null) list.scrollTop = anchoredScrollTop(list, gap);
  }, [boxHeight]);

  /** Take the bearing the resize will steer back to. Runs before the box moves. */
  const takeAnchor = (): void => {
    const list = listRef.current;
    anchorRef.current = list === null ? null : bottomGap(list);
  };

  // No busy guard: a message typed during a turn joins the queue rather than
  // being refused, which is the whole reason the queue exists.
  const send = (): void => {
    const text = draft.trim();
    if (text === "") return;
    setDraft("");
    callbacks.onSend({ text });
  };

  /** How far the box may be dragged, straight off the CSS that drew it. */
  const bounds = (box: HTMLTextAreaElement): { min: number; max: number } => {
    const style = window.getComputedStyle(box);
    return heightBounds(style.minHeight, style.maxHeight);
  };

  /**
   * The box's height in the same coordinates as its own min and max — which is
   * whichever box `box-sizing` names. getBoundingClientRect is always the
   * border box, so measuring with it while clamping against content-box limits
   * drifts by the padding on every step of a keyboard resize.
   */
  const currentHeight = (box: HTMLTextAreaElement): number =>
    pxLength(window.getComputedStyle(box).height) ?? box.getBoundingClientRect().height;

  // Pointer capture rather than window listeners: the pointer keeps reporting
  // to the grip once it has left it, and the browser tears the gesture down
  // itself if something else claims the pointer mid-drag.
  const startResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    const box = boxRef.current;
    if (box === null) return;
    event.preventDefault();
    const grip = event.currentTarget;
    const startY = event.clientY;
    const startHeight = currentHeight(box);
    const limits = bounds(box);
    // Once, at the start. Re-reading it per move would measure a transcript the
    // previous move had already corrected, and the rounding would accumulate
    // across the drag.
    takeAnchor();
    grip.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent): void => setBoxHeight(draggedHeight(startHeight, e.clientY - startY, limits));
    const stop = (): void => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", stop);
      grip.removeEventListener("pointercancel", stop);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", stop);
    grip.addEventListener("pointercancel", stop);
  };

  /** The same gesture without a pointer — one line per press. */
  const nudgeResize = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const box = boxRef.current;
    const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (box === null || step === 0) return;
    event.preventDefault();
    takeAnchor();
    setBoxHeight(draggedHeight(currentHeight(box), step * 24, bounds(box)));
  };

  return (
    <div className="cb-chat">
      <header className="cb-chat-header">
        <div className="cb-chat-controls">
          {props.busy ? <span className="cb-chat-status">{props.status ?? "thinking…"}</span> : null}
          {/* Beside the status, because the status is the thing it stops. */}
          {running ? (
            <button className="cb-quiet-control cb-stop" title="Stop this turn (Escape)" onClick={() => callbacks.onInterrupt()}>
              <span className="cb-stop-glyph" aria-hidden="true" />
              Stop
            </button>
          ) : null}
        </div>
      </header>
      <div className="cb-chat-list" ref={listRef}>
        {props.items.length === 0 ? (
          <p className="cb-chat-empty">
            Nothing said yet. Tell the interviewer what you are working on — it asks one question at a
            time and files your answers into the graph as it goes.
          </p>
        ) : null}
        {groupActivity(props.items, props.busy).map((row) =>
          row.kind === "group"
            ? <ActivityPanel key={row.key} row={row} />
            : <TranscriptRow key={row.key} item={row.item} callbacks={callbacks} />,
        )}
      </div>
      {/* Only while there is a turn to wait for. A message inside its own hold
          is waiting on the clock, not on the model, and says so by being gone
          again half a second later. */}
      {props.busy && hasWaiting(props.queued) ? <p className="cb-queued-note">Waiting for this turn to finish</p> : null}
      {props.queued.length > 0 ? (
        <ul className="cb-queued">
          {props.queued.map((message, i) => (
            <li
              key={i}
              className={`cb-queued-item${message.canceled ? " cb-queued-canceled" : ""}${message.label === undefined ? "" : " cb-queued-preset"}`}
            >
              <span className="cb-queued-text">{message.label ?? message.text}</span>
              {message.canceled ? (
                <>
                  <em className="cb-queued-state">canceled</em>
                  {/* The one live thing on a dead row, so it does not hide until
                      hovered the way the × does. */}
                  <button
                    className="cb-queued-resend"
                    aria-label="Send this message after all"
                    title="Send this message after all"
                    onClick={() => callbacks.onQueuedCanceled(i, false)}
                  >
                    ↻
                  </button>
                </>
              ) : (
                <button
                  className="cb-queued-cancel"
                  aria-label="Cancel this message"
                  title="Cancel this message"
                  onClick={() => callbacks.onQueuedCanceled(i, true)}
                >
                  ×
                </button>
              )}
              {/* Bottom-right, and only here: this row is a message that has
                  never left, so throwing it away really does unsay it. The same
                  bin on a message the model has already read could only hide it
                  from you. */}
              <button
                className="cb-queued-delete"
                aria-label="Delete this message"
                title="Delete this message — it is not sent"
                onClick={() => callbacks.onQueuedDeleted(i)}
              >
                🗑
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {/* The line between the transcript and the composer is also the handle
          that moves it — the boundary you are dragging is the boundary you can
          see. Double-click puts it back. */}
      <div
        className="cb-composer-grip"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the message box"
        title="Drag to resize the message box — double-click to reset"
        tabIndex={0}
        onPointerDown={startResize}
        onDoubleClick={() => {
          takeAnchor();
          setBoxHeight(null);
        }}
        onKeyDown={nudgeResize}
      />
      <div className="cb-chat-composer">
        <textarea
          ref={boxRef}
          style={boxHeight === null ? undefined : { height: `${boxHeight}px` }}
          value={draft}
          placeholder={running ? "Enter queues this for when the turn ends" : "Say something to the interviewer — Enter sends"}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
            // Escape stops the turn the way it does in Claude Code. It is the
            // keyboard's way to the button on the right, so it only means that
            // while there is something to stop.
            if (e.key === "Escape" && running) {
              e.preventDefault();
              callbacks.onInterrupt();
            }
          }}
        />
        {/* Send and nothing else, always. This slot used to hold Stop while a
            turn was up, and React — same tag, same place — kept the one DOM
            node and swapped only the handler, so the button under your finger
            became Stop the moment the send it had just made marked the panel
            busy. A second press inside that gesture then cancelled the turn the
            first had started. Stopping lives on the header now, out of reach of
            the hand that sends. */}
        <button className="cb-send" onClick={send} disabled={draft.trim() === ""}>Send</button>
      </div>
      <div className="cb-composer-bar">
        <ControlMenu
          name="Model"
          value={props.model}
          options={Object.entries(props.modelLabels)}
          onPick={callbacks.onModelChange}
        />
        {effort === null ? null : (
          <>
            <span className="cb-composer-bar-label">Effort:</span>
            <ControlMenu
              name="Effort"
              value={effort}
              options={levelsFor(props.model).map((level) => [level, EFFORT_LABELS[level]])}
              onPick={(level) => callbacks.onEffortChange(level as EffortLevel)}
            />
          </>
        )}
        {props.context === null ? null : <ContextRing fill={props.context} />}
      </div>
      <PresetRow open={props.presetsOpen} openQuestions={props.openQuestions} callbacks={callbacks} />
    </div>
  );
}

/**
 * The canned openings, under the box you type in.
 *
 * A preset says its text as though you had typed it, so it goes out through the
 * same `onSend` as Enter — which is what gets it queued behind a running turn,
 * recorded in the transcript when it actually goes, and stoppable. There is no
 * separate path for it because there is no separate thing happening.
 *
 * Collapsed still shows the toggle. A row that vanishes entirely is a feature
 * you have to remember exists.
 *
 * The toggle carries no visible word. "Presets" is its accessible name and its
 * tooltip, which is where a hint belongs — asked for, rather than sitting on
 * screen forever explaining two buttons that already say what they do.
 */
function PresetRow({
  open,
  openQuestions,
  callbacks,
}: {
  open: boolean;
  openQuestions: number;
  callbacks: ChatCallbacks;
}): React.JSX.Element {
  return (
    <div className={`cb-presets${open ? " cb-presets-open" : ""}`}>
      <button
        className="cb-presets-toggle"
        aria-label="Presets"
        aria-expanded={open}
        title={open ? "Hide the presets" : "Show the presets"}
        onClick={() => callbacks.onPresetsToggle(!open)}
      >
        {/* Points the way the row moves: right, into the space the buttons are
            about to fill, and back to the left to fold them away again. One
            glyph turned by CSS, like the activity panels, so it animates rather
            than swapping characters and reduced-motion can stop it. */}
        <span className="cb-presets-chevron" aria-hidden="true">▸</span>
      </button>
      {open
        ? visiblePresets(openQuestions).map((preset) => (
            <button
              key={preset.id}
              className="cb-preset"
              title={preset.title}
              onClick={() => callbacks.onSend({ text: preset.prompt, label: preset.label })}
            >
              {preset.label}
            </button>
          ))
        : null}
    </div>
  );
}

/**
 * A word that opens a short list above itself. Stands in for a native select,
 * whose popup is drawn by the OS and ignores the theme.
 */
function ControlMenu(props: {
  name: string;
  value: string;
  options: Array<[string, string]>;
  onPick: (value: string) => void;
}): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const current = props.options.find(([id]) => id === props.value)?.[1] ?? props.value;

  React.useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const close = (): void => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div
      className="cb-menu"
      ref={rootRef}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={buttonRef}
        className="cb-menu-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${props.name}: ${current}`}
        onClick={() => setOpen(!open)}
      >
        {current}
      </button>
      {open ? (
        <div className="cb-menu-list" role="listbox" aria-label={props.name}>
          {props.options.map(([id, label]) => (
            <button
              key={id}
              role="option"
              aria-selected={id === props.value}
              className={`cb-menu-option${id === props.value ? " cb-menu-current" : ""}`}
              autoFocus={id === props.value}
              onClick={() => {
                close();
                if (id !== props.value) props.onPick(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ContextRing({ fill }: { fill: ContextFill }): React.JSX.Element {
  const percent = fillPercent(fill);
  return (
    <span className={`cb-context cb-context-${fillTone(fill)}`} title={fillTitle(fill)}>
      {/* pathLength 100 makes the dash length the percentage itself. */}
      <svg className="cb-context-ring" viewBox="0 0 20 20" aria-hidden="true">
        <circle className="cb-context-track" cx="10" cy="10" r="8" pathLength={100} />
        <circle className="cb-context-arc" cx="10" cy="10" r="8" pathLength={100} strokeDasharray={`${percent} 100`} />
      </svg>
      <span className="cb-context-percent">{percent}%</span>
    </span>
  );
}

/**
 * The resting state of a view that does not know which project it is for. Rows
 * carry each project's size and where it sits, so choosing is a reading rather
 * than a guess at a folder path.
 *
 * The map draws its own copy of this in plain DOM (see MindmapView.drawPicker)
 * — the two share these class names and `projectRows`, which is where the
 * decisions live. Keep the markup in step.
 */
export function GraphPicker(props: {
  question: string;
  indexing: boolean;
  projects: ProjectRow[];
  offer?: FolderOffer | null;
  hint?: string | null;
  onPick(dir: string): void;
  onAdopt?(dir: string): void;
}): React.JSX.Element {
  const offer = props.offer ?? null;
  // A vault with no projects still has a list when the folder you are reading
  // could become the first one.
  const listed = props.projects.length > 0 || offer !== null;

  return (
    <div className="cb-picker">
      <h3 className="cb-picker-question">{props.question}</h3>
      {props.indexing ? (
        <p>{PICKER_INDEXING}</p>
      ) : !listed ? (
        <p>{PICKER_EMPTY}</p>
      ) : (
        <div className="cb-picker-graphs">
          {props.projects.map((row) => (
            <button
              className="cb-picker-graph"
              key={row.dir}
              aria-label={projectRowLabel(row)}
              onClick={() => props.onPick(row.dir)}
            >
              <span className="cb-picker-name">{row.name}</span>
              {row.location !== null ? <span className="cb-picker-where">{row.location}</span> : null}
              <span className="cb-picker-state" aria-hidden="true">
                <span>{noteCount(row.notes)}</span>
              </span>
            </button>
          ))}
          {offer !== null ? (
            <button
              className="cb-picker-graph cb-picker-offer"
              disabled={offer.refusal !== null}
              aria-label={offerLabel(offer)}
              onClick={() => props.onAdopt?.(offer.dir)}
            >
              <span className="cb-picker-name">{offerLabel(offer)}</span>
              {offer.location !== null ? <span className="cb-picker-where">{offer.location}</span> : null}
              {offer.refusal !== null ? (
                <span className="cb-picker-state" aria-hidden="true">
                  <span>{offer.refusal}</span>
                </span>
              ) : null}
            </button>
          ) : null}
        </div>
      )}
      {props.hint !== undefined && props.hint !== null ? <p className="cb-picker-hint">{props.hint}</p> : null}
    </div>
  );
}

/** "you stopped this" rather than "stopped": the rule says whose doing it was. */
const TURN_END: Record<TurnOutcome, string> = {
  done: "turn done",
  stopped: "you stopped this turn",
  error: "turn errored",
};

function TranscriptRow({ item, callbacks }: { item: ActivityItem; callbacks: ChatCallbacks }): React.JSX.Element {
  switch (item.kind) {
    case "user":
      // A preset stands in the column as the button that sent it, not as the
      // paragraph of standing instructions behind it. The text is still on the
      // item, so the record is exact — it is just not what you read.
      return item.label === undefined ? (
        <div className="cb-msg cb-msg-user">{item.text}</div>
      ) : (
        <div className="cb-msg cb-msg-preset">{item.label}</div>
      );
    case "assistant":
      return <MarkdownBlock markdown={item.markdown} streaming={item.streaming} render={callbacks.renderMarkdown} />;
    case "approval":
      return <ApprovalCard item={item} callbacks={callbacks} />;
    case "notice":
      return <div className={`cb-notice cb-notice-${item.tone}`}>{item.text}</div>;
    case "result":
      // The rule is the row: a turn boundary that happens to carry its cost,
      // rather than one more block of content in the column. A failure gets to
      // say why on the line under it, because a rule reading "turn errored" and
      // nothing else sends you looking through logs for what it already knew.
      return (
        <>
          <div className={`cb-turn-end${item.outcome === "error" ? " cb-turn-end-error" : ""}`}>
            <span>{TURN_END[item.outcome]} · ${item.costUsd.toFixed(2)}</span>
          </div>
          {item.reason === undefined ? null : <p className="cb-turn-end-reason">{item.reason}</p>}
        </>
      );
  }
}

function MarkdownBlock({ markdown, streaming, render }: { markdown: string; streaming: boolean; render: (el: HTMLElement, md: string) => void }): React.JSX.Element {
  const ref = React.useRef<HTMLDivElement>(null);
  // MarkdownRenderer.render is async-append; re-running it per delta lets an
  // old render's continuation land after a newer clear. So the streaming
  // bubble is plain text, and markdown renders once on the finalized message.
  React.useEffect(() => {
    const el = ref.current;
    if (el === null || streaming) return;
    el.replaceChildren();
    render(el, markdown);
  }, [markdown, streaming, render]);
  return (
    <div className={`cb-msg cb-msg-assistant${streaming ? " cb-streaming" : ""}`} ref={ref}>
      {streaming ? markdown : null}
    </div>
  );
}

function ActivityPanel({ row }: { row: ActivityGroup }): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  // The chevron is one glyph rotated by CSS, so opening animates rather than
  // swapping characters — and reduced-motion can switch that off in styles.
  const classes = ["cb-activity", open ? "cb-activity-open" : "", row.running ? "cb-activity-running" : ""];
  return (
    <div className={classes.filter((c) => c !== "").join(" ")}>
      <button className="cb-activity-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="cb-activity-chevron" aria-hidden="true">▸</span>
        <span className="cb-activity-label">{groupTitle(row)}</span>
      </button>
      {open ? (
        <ul className="cb-activity-body">
          {row.lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ApprovalCard({ item, callbacks }: { item: Extract<TranscriptItem, { kind: "approval" }>; callbacks: ChatCallbacks }): React.JSX.Element {
  const [why, setWhy] = React.useState("");
  if (item.resolution !== "pending") {
    return <div className="cb-approval cb-approval-settled">{item.toolName} {item.targetPath ?? ""} — {item.resolution}</div>;
  }
  return (
    <div className="cb-approval">
      <div className="cb-approval-title">{item.title ?? `Outside the graph: ${item.targetPath ?? item.toolName}`}</div>
      <div className="cb-approval-reason">{item.reason}</div>
      <div className="cb-approval-actions">
        <button onClick={() => callbacks.onApprove(item.id, true)}>Allow</button>
        <button onClick={() => callbacks.onApprove(item.id, false, why.trim() === "" ? undefined : why.trim())}>Deny</button>
        <input placeholder="why not (optional, the model sees it)" value={why} onChange={(e) => setWhy(e.target.value)} />
      </div>
    </div>
  );
}
