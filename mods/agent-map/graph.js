import { fadeDuration, fadeStart } from './tracking.js'

// Unlisted helpers report completion to their parent, just as in Herdr's Agents panel.
const helperStates = new Map([
  ['error', 'blocked'], ['blocked', 'blocked'], ['working', 'working'], ['done', 'idle'], ['idle', 'idle'],
])

// Only addressable nodes can participate in Herdr's terminal navigation.
export const nodeKey = node => node.key ?? node.address
export const isCore = node => !node.parent && node.kind !== 'internal'

// Herdr prefixes remote addresses and IDs, but core labels are machine-local.
export function terminalLabel(t, key) {
  const machine = t.address.slice(0, t.address.lastIndexOf('/') + 1)
  return t.labels?.[key] ? machine + t.labels[key] : null
}

export function buildMap({ spaces, agents, terminals, tracking, now = Date.now() }) {
  const map = spaces.map(({ id, name, active }) => ({ id, name, active, nodes: [], departing: [], shells: [], trails: [] }))
  const bySpace = new Map(map.map(s => [s.id, s]))
  const listed = new Map(agents.map(a => [a.address, a]))
  const core = new Map(terminals.map(t => [t.address, t]))
  const sessions = new Map(tracking?.sessions?.map(s => [s.address, s]))
  const resolved = new Map()

  function resolve(address) {
    if (resolved.has(address)) return resolved.get(address)
    resolved.set(address, null)
    const a = listed.get(address)
    const t = core.get(address)
    if (t?.state !== 'live' || t.program?.shell) return null
    // Herdr can identify a foreground CLI before it sends its first OSC report.
    const session = sessions.get(address)
    const pid = t.foreground?.pid ?? (session ? t.pid : undefined)
    const cli = pid && ['codex', 'claude'].includes(t.program?.key)
    const status = t.status ? a?.status ?? helperStates.get(t.status) : cli && 'unknown'
    if (!status) return null
    const parent = t.parent && resolve(t.parent)
    const space = a?.space ?? terminalLabel(t, 'herdr.space') ?? parent?.space
    if (!bySpace.has(space)) return null
    const direct = parent?.space === space ? parent : null
    const app = t.program?.name || t.report?.app || a?.program?.name || a?.app
    const title = (t.report?.title || a?.title || t.title)?.replace(/^\[ [!.] \] /, '').trim()
    const tabName = a?.tab_name !== String(a?.tab_index) && a?.tab_name
    const node = {
      address, space, tab: a?.tab ?? terminalLabel(t, 'herdr.tab') ?? direct?.tab ?? null, pane: a?.pane ?? null,
      name: a?.pane_name || title || t.name || tabName || t.template || app || address,
      created: t.created_ms ?? null, pid,
      app: app || 'Agent',
      program: t.report?.app || (cli && t.program?.key === 'claude' ? 'claude-code' : t.program?.key) || a?.app || app,
      status, since: a ? a.since : t.status_ms ?? null,
      parent: direct?.address ?? null, relation: direct ? 'delegation' : null,
    }
    if (session?.space === space) {
      node.session = session.session
      node.tool = session.tool
    }
    resolved.set(address, node)
    bySpace.get(space).nodes.push(node)
    return node
  }

  for (const address of listed.keys()) resolve(address)
  for (const t of core.values()) {
    if (!t.program?.shell) resolve(t.address)
    else if (t.state === 'live') {
      const space = bySpace.get(terminalLabel(t, 'herdr.space'))
      space?.shells.push({
        kind: 'terminal', address: t.address, space: space.id, created: t.created_ms ?? null,
        tab: terminalLabel(t, 'herdr.tab'), name: t.name || t.program.name || 'Terminal', app: 'Terminal',
      })
    }
  }
  const numbers = new Map()
  const internal = new Map()
  // This index resolves links in the current session. The UI key also
  // includes the host process and survives a confirmed ownership upgrade.
  const identity = ({ address, host, tool, session }, id) => JSON.stringify([address ?? host, tool, session, id])
  for (const { address: host, ...child } of tracking?.agents ?? []) {
    const space = bySpace.get(child.space)
    if (!space) continue
    const main = resolved.get(host)
    const owner = child.session && main?.space === space.id && main.session === child.session ? host : null
    // The hook identifies a hosting process, never an input target.
    const created = core.get(host)?.created_ms
    const pid = core.get(host)?.foreground?.pid ?? core.get(host)?.pid
    const initialSession = child.initiallyUnowned ? null : child.session
    const key = JSON.stringify([host, created, pid, child.tool, initialSession, child.id])
    const role = child.role || '子代理'
    const group = JSON.stringify([child.space, role])
    const number = (numbers.get(group) ?? 0) + 1
    numbers.set(group, number)
    internal.set(identity({ ...child, host }, child.id), {
      ...child, key, host, owner, created, pid, kind: 'internal', address: null,
      app: child.tool === 'claude' ? 'Claude Code' : 'Codex', program: child.tool,
      name: child.task || role + ' #' + number, number, since: child.at,
    })
  }
  // A direct parent can be reported after its child. Resolve only within
  // this exact host and CLI session, never by title, role or working folder.
  const path = []
  function attach(node) {
    if (node.relation !== undefined) return
    const cycle = path.indexOf(node)
    if (cycle >= 0) {
      for (const member of path.slice(cycle)) member.parent = undefined
      return
    }
    const parent = node.parent && internal.get(identity(node, node.parent))
    if (parent) {
      path.push(node)
      attach(parent)
      path.pop()
    }
    const direct = node.owner && (node.parent === null ? node.owner : node.parent && parent?.key)
    node.parent = direct || node.owner
    node.relation = direct ? 'delegation' : node.owner ? 'ownership' : null
    const space = bySpace.get(node.space)
    node.fadeAt = fadeStart(node)
    if (now >= node.fadeAt) {
      node.opacity = 1 - (now - node.fadeAt) / fadeDuration
      if (node.opacity > 0) space.departing.push(node)
    } else space.nodes.push(node)
  }
  for (const node of internal.values()) attach(node)
  for (const activity of tracking?.activities ?? []) {
    const { space, address, tool, session, id, kind, at } = activity
    // A shared host never implies that the main agent did the work.
    const node = id ? internal.get(identity(activity, id)) : session && resolved.get(address)
    const target = node?.space === space && node.tool === tool && node.session === session ? nodeKey(node) : null
    bySpace.get(space)?.trails.push({ target, kind, at })
  }
  return map
}
