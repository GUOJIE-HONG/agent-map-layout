function identity(node) {
  return JSON.stringify([node.address, node.created, node.program])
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
