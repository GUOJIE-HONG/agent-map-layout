function connected(address, machines) {
  const machine = address.includes('/') ? address.split('/')[0] : null
  return machines.some(m => m.name === machine && m.layout === 'ready')
}

function sameAgent(node, other) {
  return other && node.address === other.address && node.space === other.space &&
    node.created === other.created && node.program === other.program
}

export function sameSession(node, target) {
  return sameAgent(node, target) && node.generation === target.generation
}

export function selection({ address, space, created, program, generation }) {
  return { address, space, created, program, generation }
}

function resolve(target, { map, terminals, machines }) {
  const space = map.find(s => s.id === target.space)
  const node = space?.nodes.find(n => sameSession(n, target))
  const terminal = terminals.find(t => t.address === target.address)
  let warning
  if (!connected(target.address, machines)) warning = '目前無法連線至這個 session。'
  else if (terminal?.state !== 'live') warning = '這個 session 已結束。'
  else if (!node || terminal.program?.shell) warning = '找不到原來的 agent，請重新選取。'
  return { space, node, warning }
}

export class SessionRoute {
  constructor(views = new Map()) {
    this.views = views
    this.generations = new Map()
    this.serial = 0
  }

  // Herdr has no immutable process ID. An address that disappears or
  // changes identity cannot revive a pending click by switching back.
  observe(live) {
    const next = new Map()
    for (const space of live.map) {
      for (const node of space.nodes) {
        const previous = this.generations.get(node.address)
        node.generation = sameAgent(node, previous) ? previous.generation : ++this.serial
        if (connected(node.address, live.machines)) next.set(node.address, node)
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

  back(snapshot, warning) {
    const id = this.session.space
    const result = resolve(this.session, snapshot)
    warning ??= result.warning
    const view = this.views.get(id) ?? { yaw: 0, pitch: 0 }
    if (warning) delete view.selected
    else view.selected = selection(this.session)
    this.session = undefined
    this.views.set(id, view)
    return { space: result.space, view, warning }
  }

  open(target, snapshot) {
    const { space, node, warning } = resolve(target, snapshot)
    if (warning) return { session: this.session, warning }
    this.session = node
    return { session: node, space }
  }
}
