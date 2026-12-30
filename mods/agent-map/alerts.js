import { nodeKey } from './graph.js'

function identity(node) {
  return JSON.stringify([nodeKey(node), node.created, node.program])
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
  }

  get current() {
    return this.queue[0]
  }

  update(map, now) {
    const blocked = new Set()
    const resolved = new Set()
    for (const space of map) {
      for (const node of space.nodes) {
        const key = identity(node)
        if (node.status !== 'blocked') {
          resolved.add(key)
          continue
        }
        blocked.add(key)
        if (this.blocked && !this.blocked.has(key)) {
          this.queue.push({ key, space: space.name, node })
        }
      }
    }
    this.blocked = blocked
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
    if (action === 'open') return notice.node
  }
}
