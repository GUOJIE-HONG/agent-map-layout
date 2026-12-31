# Agent Map

**English** | [繁體中文](README.zh-TW.md)

![Agent Map](preview.png)

A spherical workspace graph built natively for Herdr. Pick **Agent Map** from the layout menu to open it, or pick your previous layout to leave. Each sphere is one workspace. Main agents sit side by side at its center, and subagents branch out from them. Hover over a name to see its full title, program, status and terminal address, if known.

Click the icon or the "Agent Map" title in the top left to open Herdr's own settings in the graph's colors. Press Esc to close them.

The interface is available in English (the default) and Traditional Chinese. Switch in Settings → Look with **語言 / Language**. The change applies right away.

## Create a workspace or return to a terminal

Click "＋" next to the workspace switcher in the top bar, choose a local project folder, then click **Codex**, **Claude Code** or **Terminal**. The workspace is created only after you pick a tool, and its terminal then opens full screen. You can cancel at any point before that.

Below the sphere, **＋ Add agent** starts another main agent in the same workspace. **Terminals**, shown with a count, lists the workspace's plain terminals. Pick one by address to return to that shell, or click **＋ Add terminal** to open a new one. Plain terminals don't count as agents. If you start Codex or Claude Code from a shell, the agent appears on the graph once Herdr recognizes it.

Click the sphere and the "＋" in the top bar becomes "−", which closes that workspace. Click the sphere again, click outside it or switch workspaces to get "＋" back. Before closing, Agent Map shows how many agents and plain terminals will end and asks you to confirm. Closing can't be undone.

If you entered from the Terminal list, quitting the agent leaves you in the original shell. If you entered from an agent node, quitting the agent returns you to the graph. Closing the terminal returns you to the graph either way, with your view and any still-valid selection intact.

Creating workspaces, agents and terminals requires the `herdr-app` command that ships with Herdr App to be on your PATH. Agent Map starts each tool with the launch arguments Herdr detected, and identifies the new target by the workspace, tab and terminal address that `herdr-app do` returns. If a tool isn't installed, install its CLI first. If something was created but Agent Map couldn't confirm the target, check the graph before trying again so you don't open it twice.

## Track internal subagents

With [local tracking](docs/tracking.md) enabled, subagents that Codex CLI and Claude Code start inside a single terminal each get their own node. If a main agent starts five identifiable subagents, the top bar shows six agents. Tool activity such as searching, reading files or running commands doesn't add to the count.

A solid line is a confirmed direct delegation. A dashed line means the main agent is known but the direct delegator isn't confirmed yet. A subagent whose workspace is all that's known stands alone. Task names come from the tool. Without one, subagents are told apart by role and number, such as "Explore #3".

### Read the activity trails

When an agent reads a file, points of light converge on its node. When it edits, they spread outward. A search shows an expanding ring, and a command shows a brief pulse. Activity that can only be tied to a workspace appears at the edge of the sphere. Once a delegation is confirmed, a beam travels along the line to the subagent. When a node leaves, light flows back along its known connection.

During busy periods, repeated operations of the same kind by one agent share a single effect. Turning on **降低動態效果 / Reduce motion** stops the background digital rain and skips these effects and the page transitions. You can still rotate the sphere, click nodes and see connections and status.

## Enter and leave a session

If an agent has its own terminal, click its node or name to continue in that native terminal. **Back to graph** in the top left returns to the agent's workspace with the same angle and selection. To skip the transition in and out, turn on **降低動態效果 / Reduce motion** in Settings → Look.

Clicking an internal subagent that shares a terminal opens a details panel on the right, and the graph keeps its angle. The panel lists what is known of the task name, tool, role, main agent's address, status, elapsed time and latest activity type. Elapsed time starts when the subagent was first observed. Activity that can only be tied to a workspace isn't listed. Once ownership is confirmed, **Go to main agent** takes you to the main agent's terminal.

If a subagent leaves while you are reading its details, the panel keeps the last known information and marks it **Ended**. After you close the panel with ×, old notifications can't reopen it. If the connection is lost, the panel shows **Status unknown**, so you don't mistake it for finished work.

In Herdr 0.1.21, a `{ "agent": "focused" }` block switches to another agent when its target ends. To keep input from going to the wrong place, Agent Map first checks the connection, the full terminal address and the agent's identity. It then shows a terminal block pinned to that address in a full-screen Herdr dialog, and syncs the selection with `agent.focus`. Subtasks without their own pane can take input directly too. If the target is no longer valid, Agent Map tells you and returns to the graph. It never opens another shell instead.

## Remaining usage

The graph and sessions both show Codex and Claude account usage in the top right. Hover over an account to see its full name, the balance for each period and the reset times in local time. Balances below 20% turn amber. With more than three accounts, the usage area scrolls vertically.

On macOS, Agent Map shows the local cache first. If your Herdr settings folder already contains `mods/dbz-status/usage.py`, Agent Map runs it with `/usr/bin/python3` while the graph or a session is visible, and the script queries usage through the services you are signed in to. With no cache it queries right away, then every 5 minutes. With a recent cache it waits out the 5 minutes first. The graph and sessions share the same schedule. Agent Map stops sending new queries while you use another layout or the window is hidden.

Agent Map checks the existing cache once a minute. It is at `~/Library/Caches/herdr-sessions/usage.json` on macOS and `~/AppData/Local/herdr-sessions/usage.json` by default on Windows. On other platforms, or without the usage script, Agent Map only reads the cache. It doesn't change your sign-in settings or store usage anywhere else.

Only accounts and periods reported by the source are shown. If an update fails, the last successful read is more than 10 minutes old or a period has passed its reset time, the last balance stays and is marked **Stale**. If an account needs you to sign in again, its old value is hidden and it shows **Sign in**. An account with no readings shows **No data**, and a period without one shows **N/A**.

## Notifications

While the graph is open, a notification appears in the top right for about five seconds whenever an agent in any workspace newly enters **Needs you**. Subagents that share a terminal each send their own. You also get a **Done** notification when an agent you can't currently see finishes its turn: on the graph, agents in other workspaces, and in a session, every agent except the one you're in. Subagents finishing don't notify. Multiple notifications appear one after another, and the countdown pauses while the pointer or keyboard focus is inside. Whether you click × or let it time out, the node keeps its status. **Needs you** goes ahead of any **Done** notifications still waiting.

For an agent with its own terminal, click **Open session**. For an internal subagent in a shared terminal, click **View details**. Agent Map checks the original target again before opening it. If the target has quit, lost its connection or changed sessions, you stay where you are and see a message.

Agent Map replaces Herdr's task notifications only while it is the active layout. Herdr's sounds still follow your Herdr settings, and other notifications keep their actions and full text. If you move keyboard focus into a notification and then close it, Herdr 0.1.21 has to reattach the same terminal view before it accepts input again, so the scroll position may change.

## Install

Verified on macOS 27.3.1 with Herdr App 0.1.21 and hc 0.1.23. Install Herdr App first. You also need Node.js 22.7 or later to run the installer and tests. The graph itself uses Herdr's built-in JavaScript and GPUI Kit. The installer doesn't install or change the usage script.

Run this from the project root. If Herdr uses a custom settings folder, pass that path instead.

```sh
node install.mjs "$HOME/.config/herdr-app"
```

The installer only adds `mods/agent-map/`, `layouts/agent-map.json` and `layouts/agent-map.svg`. If any of them already exists, it stops. Back up the old version and move it away, then install again. Your existing layouts, shortcuts and mods are kept, and you choose when to switch.

To keep collecting internal activity from Codex CLI and Claude Code while you use other layouts, [enable or remove local tracking for each tool](docs/tracking.md) after installing. By default, the hooks of both tools are left alone.

## Development checks

```sh
node --test
herdr-app check "$PWD/mods/agent-map"
```

The usage tests use only sample data and a mock usage script. `herdr-app check` skips reading and querying usage. To try the installer in an empty folder, run `node install.mjs "$(mktemp -d)"`. `HERDR_APP_HOME` sets Herdr App's settings folder, but changing it alone may still connect you to your current herdr-core. Test interactions in a separate environment.

The background digital rain is three PNG layers scrolling down at different speeds, paused when the window isn't visible. The PNGs for the rain and the sphere's lighting are included. On macOS you can regenerate them with `swift tools/Textures.swift`. As you drag, GPUI reprojects the glyph streams and branches on the sphere for the current view, and draws nodes, status, labels and connections live from the workspace.
