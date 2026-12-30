function connected(address, machines) {
  const machine = address.includes('/') ? address.split('/')[0] : null
  return machines.some(m => m.name === machine && m.layout === 'ready')
}

export class SessionRoute {
  constructor(views = new Map()) {
    this.views = views
    this.generations = new Map()
    this.serial = 0
  }

  // Herdr has no immutable agent-process ID. Discard pending clicks when an
  // address drops out, even if the next report reuses every visible field.
  observe(live) {
    const next = new Map()
    for (const space of live.map) {
      for (const node of space.nodes) {
        node.generation = this.generations.get(node.address) ?? ++this.serial
        if (connected(node.address, live.machines)) next.set(node.address, node.generation)
      }
    }
    this.generations = next
    return live
  }

  check(snapshot, focus) {
    const result = this.open(this.session, snapshot)
    if (result.warning) return this.back(snapshot, result.warning)
    // A focused layout terminal has no model pane. While a menu or
    // notification has focus, Herdr may report the underlying pane instead.
    if (focus?.pane === null && focus.terminal && focus.terminal !== this.session.address) {
      return this.back(snapshot, '無法確認 session 焦點，已返回圖譜。')
    }
    return result
  }

  back({ map }, warning) {
    const { address, created, space: id } = this.session
    this.session = undefined
    const space = map.find(s => s.id === id)
    const view = this.views.get(id) ?? { yaw: 0, pitch: 0 }
    if (warning) delete view.selected
    else view.selected = { address, created }
    this.views.set(id, view)
    return { space, view, warning }
  }

  open(target, { map, terminals, machines }) {
    const space = map.find(s => s.id === target.space)
    const node = space?.nodes.find(n => n.address === target.address)
    const terminal = terminals.find(t => t.address === target.address)
    let warning
    if (!connected(target.address, machines)) warning = '目前無法連線至這個 session。'
    else if (terminal?.state !== 'live') warning = '這個 session 已結束。'
    else if (!node || terminal.program?.shell || node.created !== target.created ||
      node.program !== target.program || node.generation !== target.generation) {
      warning = '找不到原來的 agent，請重新選取。'
    }
    if (warning) return { session: this.session, warning }
    this.session = node
    return { session: node, space }
  }
}
