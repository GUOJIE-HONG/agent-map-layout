import { toolKey } from './tools.js'

// This reducer is shared by the local hook and the replay tests. Only copy
// fields needed for the live map. The hook payload itself never crosses to GPUI.
function identifier(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(value) ? value : null
}

function localCLI(terminal, tool) {
  if (!terminal || terminal.state !== 'live' || !/^t[a-z0-9]+$/.test(terminal.address)) return false
  if (!Number.isSafeInteger(terminal.created_ms) || terminal.program?.shell) return false
  const key = terminal.program?.key ?? terminal.report?.app
  return toolKey(key) === tool
}

const kinds = new Map([
  ['Read', 'read'], ['read_file', 'read'], ['view_image', 'read'],
  ['Edit', 'write'], ['Write', 'write'], ['NotebookEdit', 'write'], ['apply_patch', 'write'],
  ['Grep', 'search'], ['Glob', 'search'], ['WebSearch', 'search'], ['grep_files', 'search'],
  ['Bash', 'execute'], ['PowerShell', 'execute'], ['exec_command', 'execute'],
])

function delegation(tool, hook) {
  if (hook.hook_event_name !== 'PostToolUse') return {}
  if (tool === 'claude' && hook.tool_name === 'Agent') return { delegated: identifier(hook.tool_response?.agentId) }
  if (tool !== 'codex') return {}
  const name = hook.tool_name
  if (!['spawn_agent', 'close_agent', 'multi_agent_v1close_agent'].includes(name)) return {}
  let result = hook.tool_response
  if (typeof result === 'string') {
    try { result = JSON.parse(result) } catch { return {} }
  }
  if (name === 'spawn_agent') return { delegated: identifier(result?.agent_id) }
  if (result?.previous_status != null) return { removed: identifier(hook.tool_input?.target) }
  return {}
}

export const fadeDuration = 1500
export const activityDuration = kind => kind === 'execute' ? 900 : 1500

export function fadeStart(child) {
  if (child.stoppedAt == null) return child.removedAt
  return Math.min(child.removedAt ?? Infinity, child.stoppedAt + 3000)
}

// Keep only the last stop time by ID for this live session. A delayed
// delegation result says nothing about whether that agent is still active.
function retire(session, id, at) {
  const ended = session.ended ??= []
  const previous = ended.find(entry => entry[0] === id)
  if (previous) previous[1] = Math.max(previous[1], at)
  else ended.push([id, at])
}

function expired(child, now) {
  return now >= fadeStart(child) + fadeDuration
}

export function recordHook(state, tool, terminal, hook, at) {
  if (!localCLI(terminal, tool)) return
  const { address, created_ms: created } = terminal
  const pid = terminal.foreground?.pid ?? terminal.pid
  const feed = state[tool] ??= {}
  feed.sessions ??= []
  for (const item of feed.sessions) {
    item.activities = item.activities.filter(a => at - a.at < activityDuration(a.kind))
    item.children = item.children.filter(child => {
      if (!expired(child, at)) return true
      retire(item, child.id, child.at)
      return false
    })
  }
  const event = hook.hook_event_name
  if (typeof event !== 'string') return
  // PermissionRequest runs before other hooks can auto-approve. Only a
  // prompt actually presented for an identified agent is a confirmed wait.
  const waiting = tool === 'claude' && event === 'Notification' &&
    ['permission_prompt', 'elicitation_dialog', 'elicitation_url_dialog', 'agent_needs_input'].includes(hook.notification_type)
  if (event === 'Notification' && (!waiting || !identifier(hook.agent_id))) return
  const kind = event === 'PreToolUse' && kinds.get(hook.tool_name)
  const actor = identifier(hook.agent_id)
  const sessionID = identifier(hook.session_id)
  const role = identifier(hook.agent_type)
  const customMain = tool === 'claude' && role && sessionID && (event === 'SessionStart' ||
    feed.sessions.some(s => s.address === address && s.created === created && s.pid === pid &&
      s.session === sessionID && s.mainRole === role))
  const missingActor = !actor && ((hook.agent_type && !customMain) ||
    hook.agent_id !== undefined || event.startsWith('Subagent'))
  const owner = missingActor ? null : sessionID
  const { delegated, removed } = delegation(tool, hook)
  const id = delegated || removed || actor
  if (!owner && !id && !kind) return
  let session = feed.sessions.find(s => s.address === address && s.session === owner)
  if (event === 'SessionEnd') {
    feed.sessions = feed.sessions.filter(s => s !== session || s.pid !== pid || s.created !== created)
    return
  }
  // A successful delegation may reach the hook file before SubagentStart
  // (the hook processes run concurrently). Fill gaps without rolling back
  // a newer state, and only within the very same terminal and CLI session.
  if (event === 'SubagentStart' && session?.pid === pid && session?.created === created) {
    const existing = session.children.find(c => c.id === id)
    if (existing && at < existing.at) {
      existing.started = Math.min(existing.started, at)
      if (identifier(hook.agent_type)) existing.role ??= hook.agent_type
      return
    }
  }
  if (feed.sessions.some(s => s.address === address && s.started > at &&
    (s.created !== created || s.pid !== pid || (s.session && owner && s.session !== owner)))) return
  feed.sessions = feed.sessions.filter(s => s.address !== address ||
    (s.created === created && s.pid === pid && (event !== 'SessionStart' || s.session === owner)))
  if (owner && feed.sessions.some(s => s.address === address && s.session && s.session !== owner)) return
  if (!feed.sessions.includes(session)) session = null
  if (!session) {
    session = { address, created, pid, started: at, session: owner, children: [], activities: [] }
    feed.sessions.push(session)
  }
  if (event === 'SessionStart' && customMain && !actor) session.mainRole = role
  // A report with no session can still identify a specific child in
  // this process. Transfer that child only, never workspace-only activity.
  if (id) {
    const other = feed.sessions.find(s => s !== session && s.address === address &&
      (!owner || !s.session) && s.children.some(c => c.id === id))
    if (other) {
      if (owner) {
        const index = other.children.findIndex(c => c.id === id)
        const [matched] = other.children.splice(index, 1)
        matched.initiallyUnowned = true
        session.children.push(matched)
      } else session = other
    }
  }
  if (id) {
    const ended = feed.sessions.find(s => s.address === address &&
      (!owner || !s.session || s === session) && s.ended?.some(([key]) => key === id))
    if (ended) {
      const index = ended.ended.findIndex(([key]) => key === id)
      if (removed) return retire(ended, id, at)
      if (at <= ended.ended[index][1] || delegated || event === 'SubagentStop') return
      ended.ended.splice(index, 1)
    }
  }
  if (kind) {
    const call = identifier(hook.tool_use_id)
    if (session.activities.some(a => a.id === id && a.call === call && (call || a.at === at && a.kind === kind))) return
    session.activities.push({ id, kind, at, call })
  }
  if (!id) return
  let child = session.children.find(c => c.id === id)
  if (!child) {
    if (removed) return retire(session, id, at)
    child = { id, started: at }
    session.children.push(child)
  }
  if (delegated) {
    if (owner && (!hook.agent_id || actor) && child.parent !== actor) {
      child.parent = actor
      child.delegatedAt = at
    }
    const task = tool === 'claude' ? hook.tool_input?.description : hook.tool_input?.task_name
    if (typeof task === 'string' && task.trim()) child.task = task.trim().replace(/[\r\n]+/g, ' ').slice(0, 128)
    if (child.at) return
  }
  if (at < child.at) return
  child.at = at
  if (removed) {
    child.removedAt ??= at
    return
  }
  if (!delegated && identifier(hook.agent_type)) child.role = hook.agent_type
  if (event === 'SubagentStop') {
    child.stoppedAt ??= at
    child.status = 'idle'
    return
  }
  delete child.stoppedAt
  delete child.removedAt
  child.status = waiting ? 'blocked' : 'working'
  if (kind) child.lastActivity = kind
}

function workspace(terminal, terminals) {
  const seen = new Set()
  while (terminal?.state === 'live' && !seen.has(terminal) && !terminal.address.includes('/')) {
    if (terminal.labels?.['herdr.space']) return terminal.labels['herdr.space']
    seen.add(terminal)
    terminal = terminals.find(t => t.address === terminal.parent)
  }
}

export function trackingSnapshot(state, terminals, now) {
  const agents = [], sessions = [], activities = []
  const tools = {}
  for (const tool of ['codex', 'claude']) {
    const feed = state[tool]
    tools[tool] = !feed ? 'disabled' : feed.error ? 'error' : 'unknown'
    if (!feed || feed.error) continue
    for (const { address, created, pid, session, children, activities: trail } of feed.sessions ?? []) {
      const terminal = terminals.find(t => t.address === address && t.created_ms === created)
      if (!localCLI(terminal, tool) || pid !== (terminal.foreground?.pid ?? terminal.pid)) continue
      const space = workspace(terminal, terminals)
      if (!space) continue
      if (session) {
        tools[tool] = 'ok'
        sessions.push({ space, address, tool, session })
      }
      for (const activity of trail) {
        if (now - activity.at < activityDuration(activity.kind)) activities.push({ space, address, tool, session, ...activity })
      }
      for (const child of children) {
        if (expired(child, now)) continue
        agents.push({ space, address, tool, session, ...child })
      }
    }
  }
  const values = Object.values(tools)
  const status = values.includes('error') ? 'error'
    : values.every(s => s === 'ok') ? 'ok'
    : values.filter(s => s === 'disabled').length === 1 ? 'partial'
    : 'unknown'
  return { sessions, agents, activities, tools, status }
}

// Validate persisted records at the file boundary and project only the
// fields used by the map. One bad tool must not take down the other one.
const time = value => Number.isSafeInteger(value) && value >= 0
const optional = check => value => value === undefined || check(value)
const nullableID = value => value === null || identifier(value)
const activityKind = value => ['read', 'write', 'search', 'execute'].includes(value)

function fields(input, schema) {
  const value = {}
  for (const [key, valid] of Object.entries(schema)) {
    if (!valid(input[key])) throw new Error()
    if (input[key] !== undefined) value[key] = input[key]
  }
  return value
}

const childFields = {
  initiallyUnowned: optional(v => v === true),
  id: identifier, started: time, at: time, parent: optional(nullableID), role: optional(identifier),
  task: optional(v => typeof v === 'string' && v.length <= 128),
  status: v => ['working', 'blocked', 'idle'].includes(v),
  delegatedAt: optional(time), stoppedAt: optional(time), removedAt: optional(time),
  lastActivity: optional(activityKind),
}
const activityFields = { id: nullableID, at: time, kind: activityKind, call: nullableID }

function parseSession(input) {
  const session = fields(input, {
    address: v => typeof v === 'string' && /^t[a-z0-9]+$/.test(v),
    created: time, pid: v => time(v) && v > 0, started: time, session: nullableID,
  })
  session.children = input.children.map(child => fields(child, childFields))
  session.activities = input.activities.map(activity => fields(activity, activityFields))
  return session
}

export async function readTracking(read) {
  const state = {}
  for (const tool of ['codex', 'claude']) {
    try {
      const text = await read(tool)
      if (text === null) continue
      const feed = JSON.parse(text)
      state[tool] = fields(feed, { error: optional(v => typeof v === 'boolean') })
      state[tool].sessions = feed.sessions.map(parseSession)
    } catch {
      state[tool] = { error: true }
    }
  }
  return state
}
