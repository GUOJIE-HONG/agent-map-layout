import { nodeKey, terminalLabel } from './graph.js'

function connected(address, machines) {
  const machine = address.includes('/') ? address.split('/')[0] : null
  return machines.some(m => m.name === machine && m.layout === 'ready')
}

function sameAgent(node, other) {
  return other && nodeKey(node) === nodeKey(other) && node.space === other.space &&
    node.created === other.created && node.program === other.program
}

export function sameSession(node, target) {
  return sameAgent(node, target) && node.generation === target.generation
}

export function selection({ key, address, space, created, program, generation }) {
  const target = { address, space, created, program, generation }
  if (key) target.key = key
  return target
}

function resolve(target, { map, terminals, machines }, route) {
  const space = map.find(s => s.id === target.space)
  const node = space?.nodes.find(n => sameSession(n, target))
  if (!target.address) return { space, warning: '這個子代理沒有獨立終端機。' }
  const terminal = terminals.find(t => t.address === target.address)
  let warning
  if (!connected(target.address, machines)) warning = '目前無法連線至這個 session。'
  else if (terminal?.state !== 'live') warning = '這個 session 已結束。'
  else if (target.kind === 'terminal') {
    // An open Terminal follows the same shell through foreground program changes.
    // A stale list item must still point to an ordinary shell when clicked.
    if (space && terminalLabel(terminal, 'herdr.space') === space.id &&
      route.shells.get(target.address)?.generation === target.generation &&
      (terminal.created_ms ?? null) === target.created && (target === route.session || terminal.program?.shell)) {
      return { space, node: target }
    }
    warning = '找不到原來的終端機，請重新選取。'
  } else if (!node || terminal.program?.shell) warning = '找不到原來的 agent，請重新選取。'
  return { space, node, warning }
}

export class SessionRoute {
  constructor(views = new Map()) {
    this.views = views
    this.generations = new Map()
    this.shells = new Map()
    this.serial = 0
  }

  // Herdr has no immutable process ID. An address that disappears or
  // changes identity cannot revive a pending click by switching back.
  observe(live) {
    const next = new Map()
    const shells = new Map()
    for (const space of live.map) {
      for (const shell of space.shells ?? []) {
        const previous = this.shells.get(shell.address)
        shell.generation = sameAgent(shell, previous) ? previous.generation : ++this.serial
        if (connected(shell.address, live.machines)) shells.set(shell.address, shell)
      }
      for (const node of space.nodes) {
        const key = nodeKey(node)
        const previous = this.generations.get(key)
        const replaced = node.pid && previous?.pid && node.pid !== previous.pid
        node.generation = !replaced && sameAgent(node, previous) ? previous.generation : ++this.serial
        if (connected(node.address ?? node.host, live.machines)) next.set(key, node)
      }
    }
    const session = this.session
    if (session?.kind === 'terminal' && !shells.has(session.address) && !resolve(session, live, this).warning) {
      shells.set(session.address, session)
    }
    this.shells = shells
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
    const result = resolve(this.session, snapshot, this)
    warning ??= result.warning
    const view = this.views.get(id) ?? { yaw: 0, pitch: 0 }
    const reveal = !warning && this.session.kind !== 'terminal' ? selection(this.session) : undefined
    if (reveal) view.selected = reveal
    else if (view.selected && !result.space?.nodes.some(n => sameSession(n, view.selected))) delete view.selected
    this.session = undefined
    this.views.set(id, view)
    return { space: result.space, view, warning, reveal }
  }

  open(target, snapshot) {
    const { space, node, warning } = resolve(target, snapshot, this)
    if (warning) return { session: this.session, warning }
    this.session = node
    return { session: node, space }
  }
}
