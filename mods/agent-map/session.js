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

export function selection({ key, address, space, created, program, generation, session }) {
  const target = { address, space, created, program, generation }
  if (key) target.key = key
  if (session) target.session = session
  return target
}

function resolve(target, { map, terminals, machines }, route) {
  const space = map.find(s => s.id === target.space)
  const node = space?.nodes.find(n => sameSession(n, target))
  const address = target.address ?? node?.host
  if (!address) return { space, warning: '找不到原來的子代理，請重新選取。' }
  const terminal = terminals.find(t => t.address === address)
  let warning
  if (!connected(address, machines)) warning = '目前無法連線至這個 session。'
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
  } else if (!node || node.pidMissing || terminal.program?.shell ||
    (target.session && target.session !== node.session && target !== route.session)) warning = '找不到原來的 agent，請重新選取。'
  return { space, node, warning }
}

const activities = { read: '讀檔', write: '修改檔案', search: '搜尋', execute: '執行指令' }
const statuses = { working: '執行中', blocked: '需要處理', idle: '閒置' }

function describe(node, space, now = Date.now()) {
  const owner = node.owner && space.nodes.find(n => n.address === node.owner)
  const duplicate = node.task && space.nodes.some(n => n !== node && n.name === node.name)
  return {
    target: selection(node), name: node.name, tool: node.app,
    role: duplicate && node.role ? node.role + ' #' + node.number : node.role,
    ownerAddress: owner?.address, owner: owner ? selection(owner) : undefined,
    status: node.stoppedAt != null ? '回應結束' : statuses[node.status],
    elapsed: Number.isFinite(node.started) ? Math.max(0, (node.stoppedAt ?? node.removedAt ?? now) - node.started) : undefined,
    lastActivity: activities[node.lastActivity],
  }
}

// A sibling can leave while a notification waits in the queue. Keep each
// surviving role number aligned across the notice, node and details.
function keepNumbers(space, previous) {
  const used = new Map()
  for (const node of space.nodes) {
    if (node.kind !== 'internal') continue
    const old = previous.get(node.key)
    if (old?.generation !== node.generation || old.role !== node.role) continue
    node.number = old.number
    used.set(node.role, Math.max(used.get(node.role) ?? 0, old.number))
  }
  for (const node of space.nodes) {
    if (node.kind !== 'internal') continue
    const old = previous.get(node.key)
    if (old?.generation !== node.generation || old.role !== node.role) {
      node.number = Math.max(node.number, (used.get(node.role) ?? 0) + 1)
      used.set(node.role, node.number)
    }
    if (!node.task) node.name = (node.role || '子代理') + ' #' + node.number
  }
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
        if (!node.pid && previous?.pid && sameAgent(node, previous)) {
          node.pid = previous.pid
          node.pidMissing = true
        }
        const known = previous?.session ?? previous?.lastSession
        const replaced = (node.pid && previous?.pid && node.pid !== previous.pid) ||
          (known && node.session !== known && (node.session || !node.pid))
        if (known && !node.session && !replaced && sameAgent(node, previous)) node.lastSession = known
        node.generation = !replaced && sameAgent(node, previous) ? previous.generation : ++this.serial
        if (connected(node.address ?? node.host, live.machines)) next.set(key, node)
      }
      keepNumbers(space, this.generations)
    }
    const session = this.session
    if (session?.kind === 'terminal' && !shells.has(session.address) && !resolve(session, live, this).warning) {
      shells.set(session.address, session)
    }
    this.shells = shells
    this.generations = next
    if (this.details && !this.details.ended) {
      const { space, node, warning } = resolve(this.details.target, live, this)
      if (!warning) this.details = describe(node, space, live.now)
      else {
        const tracking = live.tracking?.tools[this.details.target.program]
        const lost = !connected(this.details.ownerAddress ?? node?.host ?? '', live.machines) ||
          tracking === 'error' || tracking === 'disabled'
        const last = space?.departing?.find(n => sameAgent(n, this.details.target))
        const fields = last ? describe(last, space, live.now) : this.details
        this.details = { ...fields, status: lost ? '無法確認狀態' : '已結束', ended: true, owner: undefined }
      }
    }
    return live
  }

  closeDetails() {
    this.details = undefined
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
    if (node.kind === 'internal') {
      this.session = undefined
      this.details = describe(node, space, snapshot.now)
      return { details: this.details, space }
    }
    this.closeDetails()
    this.session = node
    return { session: node, space }
  }
}
