import { nodeKey, numberedRole } from './graph.js'

function identity(node) {
  return JSON.stringify([node.space, nodeKey(node), node.created, node.program, node.pid,
    node.address ? node.session ?? node.lastSession : null])
}

// Keep the corner available even when no notice is visible. A new alert
// must not move the label the user is about to click.
export function noticeFrame(width) {
  const compact = width < 950
  const right = compact ? 12 : 24
  const w = Math.min(compact ? 268 : 374, Math.max(0, width - 2 * right))
  return { compact, right, x: width - right - w, y: compact ? 8 : 16, w, h: compact ? 52 : 76 }
}

export class Alerts {
  constructor() {
    this.queue = []
    this.waits = new Map()
    this.serial = 0
  }

  get current() {
    return this.queue[0]
  }

  update(map, now, trackingLoaded = true) {
    this.started ??= now
    const blocked = new Set()
    const resolved = new Set()
    for (const space of map) {
      for (const node of space.departing ?? []) this.waits.delete(identity(node))
      for (const node of space.nodes) {
        const key = identity(node)
        if (node.status === 'unknown' || node.pidMissing) continue
        if (node.status !== 'blocked') {
          this.waits.delete(key)
          resolved.add(key)
          continue
        }
        blocked.add(key)
        // Absence is not a resolution. Remember the event through a read
        // error, but allow a new wait that began while tracking was offline.
        const sameWait = this.waits.has(key) && this.waits.get(key) === node.since
        this.waits.set(key, node.since)
        if (sameWait) continue
        // Hooks load asynchronously, after the first Herdr-only snapshot.
        // Herdr can retain the first timestamp even after an observed transition.
        if (Number.isFinite(node.since) && node.since < this.started && !this.resolved?.has(key)) continue
        if (this.blocked && !this.blocked.has(key) && (node.address || this.trackingLoaded)) {
          const action = node.address ? 'openSession' : 'viewDetails'
          const duplicate = node.address && space.nodes.some(n => n !== node && n.name === node.name)
          const name = duplicate ? node.address + ' · ' + node.name : node.name
          this.queue.push({
            key, space: space.name, node, action, id: ++this.serial,
            // A numbered role can change language while the notice waits.
            get name() {
              if (node.address) return name
              return numberedRole(node) + (node.task ? ' · ' + node.task : '')
            },
          })
        }
      }
    }
    this.blocked = blocked
    this.resolved = resolved
    this.trackingLoaded = trackingLoaded
    this.queue = this.queue.filter(({ key }) => !resolved.has(key))
    return this.tick(now)
  }

  tick(now) {
    const notice = this.current
    if (!notice) return
    notice.until ??= now + 5000
    if (notice.paused == null && now >= notice.until) this.act(notice, 'dismiss', now)
    return this.current
  }

  hold(notice, { hover = notice.hover, focus = notice.focus }, now) {
    if (notice !== this.current) return
    notice.hover = hover
    notice.focus = focus
    if (hover || focus) notice.paused ??= now
    else if (notice.paused != null) {
      notice.until += now - notice.paused
      notice.paused = null
    }
  }

  act(notice, action, now) {
    if (notice !== this.current) return
    this.queue.shift()
    if (this.current) this.current.until = now + 5000
    if (action === 'open' && (notice.paused != null || now < notice.until)) return notice.node
  }
}
