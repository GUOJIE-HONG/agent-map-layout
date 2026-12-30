import { activityTrails } from './activity.js'
import { Carousel, globes } from './motion.js'
import { sameSession, selection } from './session.js'

function nextSwipe(swipe, dx, dy, now, threshold) {
  const gap = now - swipe.last
  swipe.last = now
  const speed = Math.abs(dx)
  if (speed <= Math.abs(dy) * 1.35) return
  swipe.reverse = dx * swipe.direction < 0 ? swipe.reverse + dx : 0
  const { previous, before } = swipe
  const rising = previous >= Math.max(2, before * 1.35) && speed >= before * 2.2
  const burst = (gap > 45 || speed >= threshold) && speed >= previous * 2.2
  swipe.rises = speed > previous ? swipe.rises + 1 : 0
  const gentle = swipe.rises >= 4 && speed >= 5 && before <= 4
  // Some trackpads omit phase boundaries. A fading tail followed by
  // renewed acceleration can start a new gesture even without "ended".
  const renewed = (!swipe.tracking || before <= 4) && now - swipe.committed > 85 &&
    (gentle || (speed >= 8 && speed > previous * 1.15 && (rising || burst)))
  if (Math.abs(swipe.reverse) < 6 && !renewed) {
    if (!swipe.reverse) {
      swipe.before = previous
      swipe.previous = speed
    }
    return
  }
  return { x: swipe.reverse ? swipe.reverse - dx : 0, y: 0, last: now }
}

export class MapInput {
  constructor() {
    this.views = new Map()
  }

  get view() {
    return this.views.get(this.current?.id)
  }

  get preview() {
    if (this.reduced || !this.current) return 0
    if (this.drag) return this.drag.preview ?? 0
    const s = this.swipe
    if (!s || s.direction || s.axis !== 'x') return 0
    const next = this.map[this.map.indexOf(this.current) + Math.sign(s.x)]
    return -s.x * (next ? 0.8 : 0.24)
  }

  update(map, frame, { session = false, reduced = false, active = true } = {}) {
    this.reduced = reduced
    this.session = session
    for (const id of this.views.keys()) {
      if (!map.some(space => space.id === id)) this.views.delete(id)
    }
    for (const space of map) {
      if (!this.views.has(space.id)) this.views.set(space.id, { yaw: 0, pitch: 0 })
      const view = this.views.get(space.id)
      const selected = view.selected
      if (selected && !space.nodes.some(node => sameSession(node, selected))) {
        delete view.selected
      }
    }
    const reported = map.find(space => space.active) ?? map[0]
    // A feed update can render the old active space between space.select
    // and Herdr publishing the new selection. Keep the in-flight destination
    // while accepting new nodes. A different host selection still wins.
    const pending = !session && !reduced && this.motion?.slide && reported?.id === this.reported
    const current = (pending && map.find(space => space.id === this.current?.id)) || reported
    this.reported = reported?.id
    const index = map.indexOf(current)
    const changed = this.current?.id !== current?.id || this.map?.indexOf(this.current) !== index
    if (session || (this.active && !active) || changed) this.cancel()
    if (session || reduced) this.motion = null
    else if (changed || !this.motion) this.motion = new Carousel(index)
    this.map = map
    this.frame = frame
    this.active = active
    this.current = current
  }

  key(keystroke) {
    if (this.session || this.drag || (keystroke !== 'left' && keystroke !== 'right')) return false
    if (!this.swipe?.direction) this.swipe = null
    this.step(keystroke === 'left' ? -1 : 1)
    return true
  }

  step(direction, now = Date.now()) {
    const index = this.map.indexOf(this.current)
    const to = index + direction
    this.current = this.map[to] ?? this.current
    this.follow(now)
  }

  follow(now = Date.now()) {
    this.motion?.move(this.map.indexOf(this.current), this.preview, this.frame, now)
  }

  globes(now = Date.now()) {
    const page = this.motion?.position(now) ?? this.map.indexOf(this.current)
    const visible = globes(this.map, this.frame, page)
    for (const globe of visible) globe.trails = this.session || this.reduced ? [] : activityTrails(globe.space, now)
    return visible
  }

  press({ x, y }, points = []) {
    if (this.session || !this.current) return
    this.cancel()
    const point = points.find(({ label: box }) =>
      box && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h
    ) ?? points.findLast(p => Math.hypot(x - p.x, y - p.y) <= p.r)
    const inside = !!point || Math.hypot(x - this.frame.x, y - this.frame.y) <= this.frame.radius
    this.drag = { x, y, point, inside, yaw: this.view.yaw, pitch: this.view.pitch }
  }

  move({ x, y }) {
    const drag = this.drag
    const dx = x - drag.x, dy = y - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 6) return false
    drag.moved = true
    if (!drag.inside) {
      const preview = Math.max(-120, Math.min(120, dx * 0.6))
      if (preview === (drag.preview ?? 0)) return false
      drag.preview = preview
      this.follow()
      return true
    }
    const { radius } = this.frame
    const yaw = drag.yaw + dx / radius * 1.88
    const pitch = Math.max(-1.43, Math.min(1.43, drag.pitch + dy / radius * 1.63))
    if (yaw === this.view.yaw && pitch === this.view.pitch) return false
    this.view.yaw = yaw
    this.view.pitch = pitch
    return true
  }

  cancel() {
    this.drag = null
    this.swipe = null
    this.follow()
  }

  release(position) {
    const drag = this.drag
    if (!drag) return
    this.move(position)
    this.drag = null
    const dx = position.x - drag.x, dy = position.y - drag.y
    if (drag.point && !drag.moved) {
      this.view.selected = selection(drag.point.node)
      return drag.point
    }
    if (!drag.inside && Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy) * 1.35) this.step(-Math.sign(dx))
    this.follow()
  }

  pinch() {
    this.swipe = null
    this.follow()
  }

  wheel({ delta, modifiers = {}, touch_phase }, now = Date.now()) {
    if (this.session || this.drag || modifiers.control || modifiers.shift || modifiers.platform || modifiers.alt) return
    if (touch_phase === 'cancelled') {
      this.swipe = null
      this.follow(now)
      return
    }
    if (touch_phase === 'started' || delta.x || delta.y) this.scroll(delta, touch_phase === 'started', now)
    if (touch_phase === 'ended') {
      if (!this.swipe?.direction) this.swipe = null
      else {
        this.swipe.tracking = false
        this.swipe.last = now
      }
    }
    this.follow(now)
  }

  scroll(delta, started, now) {
    if (started || !this.swipe || now - this.swipe.last > (this.swipe.tracking ? 500 : 100)) {
      this.swipe = { x: 0, y: 0, tracking: started }
    }
    // GPUI gives content displacement in pixels, opposite to browser deltaX.
    const dx = -delta.x
    const threshold = Math.max(38, Math.min(60, this.frame.width * 0.044))
    if (this.swipe.direction) {
      const next = nextSwipe(this.swipe, dx, delta.y, now, threshold)
      if (!next) return
      this.swipe = next
    }
    const swipe = this.swipe
    swipe.last = now
    swipe.x += dx
    swipe.y += delta.y
    const x = Math.abs(swipe.x), y = Math.abs(swipe.y)
    // A horizontal first sample can be the start of a vertical scroll.
    // Keep checking the full displacement until we commit to a page.
    if (swipe.axis === 'y') return
    if (y >= 7 && y > x * 1.35) swipe.axis = 'y'
    else swipe.axis = x >= 7 && x > y * 1.35 ? 'x' : undefined
    if (swipe.axis !== 'x') return
    if (x >= threshold) {
      swipe.previous = swipe.before = Math.abs(dx)
      swipe.committed = now
      swipe.direction = Math.sign(swipe.x)
      swipe.reverse = swipe.rises = 0
      this.step(swipe.direction, now)
    }
  }
}
