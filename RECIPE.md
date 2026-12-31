# Agent Map

A live graph of your agents and subagents, drawn on a green 3D sphere you can drag to rotate, one per Herdr workspace. Main agents sit at the center and subagents branch out from them. When a node shows an exclamation mark, click it to jump to the terminal that needs your reply, or to see what a subagent in a shared terminal is waiting for.

![Agent Map](preview.png)

**English** | [繁體中文](RECIPE.zh-TW.md)

## What you see

- The top bar is 76 px high on #020C07. In a wide window, the left side has "Agent Map" in 21 px bold, the agent count and the tracking status dot. The center has left and right arrows, the workspace name in 23 px bold, the page number and the add button. The right side lists remaining Codex and Claude usage, which turns amber below 20%.
- The graph fills the rest of the window. Its background is #000704, text is #EDFFF3 and the accent is #62FF99. Digital rain shows through the translucent sphere, and concentric circles at its center mark the main agents. Nodes on the back of the sphere are smaller and darker, and neighboring workspaces peek in from both sides. Each node has its task name and status beside it, or its role and number if it has no name.
- A solid line connects a subagent to its direct delegator. If only its main agent is known, the line is dashed. If only its workspace is known, the node stands alone. Along the bottom are the rotate hint, "＋ Add agent", page indicators, the Terminal count and the swipe hint.
- Interface text is in English by default, with Traditional Chinese as the other choice.

## How it behaves

- Drag inside the sphere to rotate it. Releasing a drag must not click a node by accident. Swipe left or right with two fingers, press the left or right arrow key, or click the arrows in the top bar to switch workspaces. Hover over a name for its full title, program, status and address, if known. Click the title in the top left to open settings, and press Esc to close them.
- Working is a bright green ball, blocked is a prominent exclamation mark, done is a cyan check and idle is a dark green ball. With no status, the label is "No status yet". When an agent newly becomes blocked, a notification queues in the top right and shows for about five seconds, pausing while the pointer or keyboard focus is inside. When a main agent out of view finishes, a "Done" notification joins the same queue, behind any blocked ones. Subagents finishing only update their node.
- Clicking a node with its own terminal opens a full-screen session, and returning keeps the sphere's angle. A subagent in a shared terminal first opens details on the right, and you can go to its main agent only once ownership is confirmed. If the target is no longer valid, show a message and don't switch.
- The "＋" in the top bar asks for a folder first, then Codex, Claude Code or Terminal. Selecting the sphere turns "＋" into "−", which lists how many agents and terminals will close and closes the workspace only after confirmation. Below the sphere you can add a main agent, open a plain terminal or return to an existing shell.
- Reading a file pulls points of light inward, editing spreads them outward, searching expands a ring and running a command pulses briefly. The background digital rain keeps falling and pauses when the window isn't visible. Reduced motion stops the rain and skips the effects and page transitions, but keeps rotation and selection. After an internal subagent ends its response, it waits 3 seconds, then fades over 1.5 seconds if there is no new activity. If it is explicitly removed, it fades right away.

## Built from

- `layouts/agent-map.json` is a vertical column with no resizable dividers. It uses the ink theme, hides the native title bar, names `agent-map` to handle toasts and adds two options: `language`, a choice of `en` (default) or `zh-TW`, and `reduce_motion`, off by default. The menu icon is `layouts/agent-map.svg`. The first block is `map-bar`, 76 px high, which drags the window and gets `{ "part": "bar" }`. The second is `map`, which fills the remaining space.
- Both blocks share the GPUI Kit View in `mods/agent-map/main.js`. `props()` tells apart the top bar, the default graph, the `part: "workspace"` dialog and notifications. The top bar in a session also has an overlay. Display settings come from `theme()`, `settings()`, `layoutOptions()` and `window()`, and navigation commands arrive through `nextCommand()`.
- The graph is built from `spaces()`, `machines()`, `agents()`, `terminals()` and `focused()`, with duplicates removed by agent identity and the order synced through `setAgentOrder()`. Nodes are projected onto the sphere and sorted by depth, and each workspace keeps its own view. The art is three PNG layers that scroll down (rain-0 to rain-2), sphere.png, 12 strand textures and SVGs including core, working, blocked, done and idle.
- All interface text is in `mods/agent-map/text.js`. Each render passes `layoutOptions().language` to `setLanguage()`, and `t()` looks up the text. Stored state keeps codes such as `ended` or `expired`, never translated text, so a switch applies everywhere at once.
- `run()` calls `app.settings`, `space.select`, `space.close` and `agent.focus`. `openOverlay()` and `closeOverlay()` manage dialogs, and a session is bound to the full terminal address after it has been checked. `pickFolder()` and `knownAgents()` choose the target, `exec()` runs `herdr-app do`, and the return value of `space.new` or `tab.new` confirms the target.
- `shared("layout")` gives the current layout, and `readTextFile()` reads the tracking data and usage cache. On macOS, if `mods/dbz-status/usage.py` is already there, `/usr/bin/python3` runs it every five minutes while Agent Map is visible to update usage. Without it, only the cache is read. No other mod is required.

## Watch out

- Creating a workspace needs `herdr-app` on the PATH. Installation and optional local tracking need Node.js 22.7 or later. Tracking also uses `hc` and `/bin/ps`, and its CLI hooks are enabled per tool as described in the [tracking guide](docs/tracking.md). Add `--no-daemon` when starting Codex 0.180.0 from a shell. When no events arrive, keep the native nodes, and never guess delegation from folders or tasks with the same name.
- In Herdr 0.1.21, a focused agent block may switch to another agent when its target quits. Check the connection, agent identity and terminal address before opening. If the user entered from an agent, return to the graph when that agent quits. If they entered from a plain terminal, stay in the original shell.
- Usage scrolls when there are more than three accounts, and is marked "Stale" after more than ten minutes without a successful update. An account with no readings shows "No data". Narrow windows shrink the title, and the page number is hidden when the workspace switcher is less than 280 px wide.

## Done when

- Switching the language in Settings → Look changes the top bar, graph, details and queued notifications at once, and no label is cut off or overlapping because of the longer language.
- With one main agent, five identifiable subagents and one plain terminal in the same workspace, the top bar counts six. Reading files doesn't raise the count.
- After you rotate a sphere, switch workspaces and come back, it keeps its angle. Clicking one of several agents with the same name connects only to the selected terminal, and an expired notification never opens another agent.
- When a subagent in a shared terminal needs attention, it notifies only once, and clicking it shows its details. The exclamation mark stays after the notification is closed.
- With tracking off and no usage cache, you can still switch workspaces, return to an existing terminal and go back to the graph.
