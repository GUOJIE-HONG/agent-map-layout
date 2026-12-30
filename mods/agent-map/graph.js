// Unlisted helpers report completion to their parent, just as in Herdr's Agents panel.
const helperStates = new Map([
  ['error', 'blocked'], ['blocked', 'blocked'], ['working', 'working'], ['done', 'idle'], ['idle', 'idle'],
])

export function buildMap({ spaces, agents, terminals }) {
  const map = spaces.map(({ id, name, active }) => ({ id, name, active, nodes: [] }))
  const bySpace = new Map(map.map(s => [s.id, s]))
  const listed = new Map(agents.map(a => [a.address, a]))
  const core = new Map(terminals.map(t => [t.address, t]))
  const resolved = new Map()

  function resolve(address) {
    if (resolved.has(address)) return resolved.get(address)
    resolved.set(address, null)
    const a = listed.get(address)
    const t = core.get(address)
    if (t?.state !== 'live' || !t.status || t.program?.shell) return null
    const status = a?.status ?? helperStates.get(t.status)
    if (!status) return null
    const parent = t.parent && resolve(t.parent)
    // Herdr prefixes remote addresses and IDs, but core labels are machine-local.
    const machine = address.slice(0, address.lastIndexOf('/') + 1)
    const label = key => t.labels?.[key] ? machine + t.labels[key] : null
    const space = a?.space ?? label('herdr.space') ?? parent?.space
    if (!bySpace.has(space)) return null
    const direct = parent?.space === space ? parent : null
    const app = t.program?.name || t.report?.app || a?.program?.name || a?.app
    const title = (t.report?.title || a?.title || t.title)?.replace(/^\[ [!.] \] /, '').trim()
    const tabName = a?.tab_name !== String(a?.tab_index) && a?.tab_name
    const node = {
      address, space, tab: a?.tab ?? label('herdr.tab') ?? direct?.tab ?? null, pane: a?.pane ?? null,
      name: a?.pane_name || title || t.name || tabName || t.template || app || address,
      created: t.created_ms ?? null,
      app: app || 'Agent',
      program: t.report?.app || t.program?.key || a?.app || app,
      status, since: a ? a.since : t.status_ms ?? null,
      parent: direct?.address ?? null,
    }
    resolved.set(address, node)
    bySpace.get(space).nodes.push(node)
    return node
  }

  for (const address of listed.keys()) resolve(address)
  for (const address of core.keys()) resolve(address)
  return map
}
