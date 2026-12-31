# Enable local agent tracking

**English** | [繁體中文](tracking.zh-TW.md)

After installing Agent Map, you can add tracking for Codex CLI and Claude Code separately, or for just one of them. Tracking has been verified on macOS and uses Node.js 22.7 or later, `/bin/ps` and Herdr's `hc`. First check that `hc --version` works in a plain Herdr terminal.

Run these commands on the computer where Agent Map is installed. If you use a custom settings folder, change the first line to the actual install path.

```sh
tracker="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/agent-map/tracking.mjs"
node "$tracker" enable codex
node "$tracker" enable claude
```

The script adds its own command to the hooks lists in `$CODEX_HOME/hooks.json` (default `~/.codex/hooks.json`) and `$CLAUDE_CONFIG_DIR/settings.json` (default `~/.claude/settings.json`). Your existing commands are kept, and the JSON is reformatted. If a file has a syntax error, doesn't match the expected settings format or is a symbolic link, the script stops without changing it. Before you update Node.js or move the install folder, remove tracking with the command at its original location, then enable it again from the new one.

Restart the CLI. If Codex asks for a review, open `/hooks`, check the command that points to this script and decide whether to trust it. The tracking script never grants that trust for you. If a CLI was already running, the graph can't recover its earlier activity. Until new events arrive, you can still use Herdr's own nodes.

### Codex needs `--no-daemon`

By default, Codex 0.180.0 runs sessions and hooks in a shared background daemon. The daemon doesn't belong to any one terminal, and the terminal address it carries is only that of the terminal that first started it. The tracking script can't verify where those reports came from, so it skips them and the graph shows no subagents.

Codex started from the graph uses the arguments Herdr detected, which already include `--no-daemon`. Add it yourself when you start Codex from a shell.

```sh
codex --no-daemon
```

## Read the status dot

Hover over the dot next to the agent count in the top bar to see the status of Codex and Claude Code separately.

| Dot | Meaning |
| --- | --- |
| Green | Both tools have session reports that match a running terminal on this computer |
| Yellow | Only one tool is enabled |
| Red | A tracking file is damaged or unreadable, or an error occurred while collecting events |
| Gray | Neither tool is enabled, or there is currently no session that can be confirmed |

The color reflects the tracking data that can be confirmed right now. If nothing is reported, check that the CLI loaded its hooks, that Codex was started with `--no-daemon`, that the Node.js path in use is still valid, and that the CLI was started in a local Herdr terminal. If the data is damaged, remove tracking for that tool and enable it again.

## Lines and departures

The graph matches reports by terminal, tool session and subagent identifiers. Tasks with the same name or folder can appear side by side. Suppose C is known to belong to A's session. The graph first draws a dashed ownership line from A to C. Once it confirms that B delegated to C directly, it draws a solid line from B to C instead. Lines never cross workspaces. If a tool doesn't provide enough identifying information, the graph won't treat another terminal with the same name as a subagent.

"Response ended" only means the agent has stopped responding for this turn. An internal subagent waits in place for 3 seconds and fades out only if there is no new activity. If the tool explicitly removes it, it fades out right away. Once fading starts, the node leaves the top bar count and can't be clicked, and it disappears with its lines within 1.5 seconds. If activity resumes while it is waiting or fading, the same node lights up again.

A node that simply has had no events for a while stays. Herdr sessions you can operate on their own still follow the status and liveness Herdr reports. The graph never closes tasks or terminals on its own.

## Local data and limits

While you use another layout or the graph is hidden, the CLIs can still update `agent-map-tracking/codex.json` or `claude.json` in the Herdr settings folder through their hooks. These two files store only the data needed to identify terminals, sessions and agents, plus roles, task names provided by the tool, relationships, activity types, status and times. The script doesn't read conversation transcripts, and it doesn't save prompts, raw commands, file contents or terminal output.

Only reports whose local Herdr terminal address, creation time, foreground process and CLI identity can be verified are tracked. Remote machines, external terminals and Codex Desktop are out of scope. When the agent behind an activity can't be confirmed, the activity is tied only to the workspace. If the CLI doesn't report a tool name, or reports only Bash, the graph can't tell what each command was for.

A session is cleared as soon as its end event arrives. Subagents that have finished leaving are no longer passed to the graph, and are removed from the file the next time the same tool reports. If a CLI quits abnormally and never sends its end event, the leftover data can't match a restarted terminal. You can clear it with the commands below.

## Remove tracking

```sh
tracker="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/agent-map/tracking.mjs"
node "$tracker" disable codex
node "$tracker" disable claude
```

Each command removes only that tool's tracking command and local tracking data. Your existing hooks, other settings and Herdr sessions are kept.
