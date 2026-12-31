import { View, div } from 'gpui-kit'
import { closeOverlay, props, settings, window, checking, layoutOptions, nextCommand, run, setAgentOrder, theme } from 'herdr'
import { back, closeBar, openSession, route, sessionHeader, snapshot, startNavigation, tapGlobe } from './navigation.js'
import { AlertBar } from './alert-view.js'
import { agentToast, toast } from './toast.js'
import { bar } from './chrome.js'
import { viewport } from './projection.js'
import { scene } from './globe.js'
import { Rain } from './rain.js'
import { activityDuration } from './tracking.js'
import { MapInput } from './gestures.js'
import { WorkspaceDialog } from './workspace.js'
import { detailsPanel } from './details.js'
import { setLanguage } from './text.js'

export default class AgentMap extends View {
  init(_props, cx) {
    if (props()?.part === 'workspace') {
      this.workspace = new WorkspaceDialog(props())
      return
    }
    if (props()?.part === 'bar') {
      this.overlay = props().overlay
      this.navigation = this.overlay ? route : startNavigation(cx)
      this.stopTracking = this.overlay
        ? this.navigation?.feed.subscribe(cx, () => true)
        : this.navigation.feed.watch(cx)
      if (this.overlay) this.stopUsage = this.navigation?.usage.watch(cx, this.overlay)
      if (this.navigation) this.alertBar = new AlertBar(this.navigation, cx)
      if (this.overlay) return
      if (!checking()) cx.spawn(async cx => {
        for (;;) {
          const command = await nextCommand()
          if (command === 'back') back()
          else if (command === 'refresh') cx.notify()
        }
      })
      return
    }
    if (props()?.overlay && typeof props().title === 'string') {
      this.toast = props()
      if (agentToast(this.toast)) closeOverlay(this.toast.overlay)
      return
    }
    this.slots = new Map()
    this.input = new MapInput()
    this.rain = new Rain()
    this.keyboard = cx.focus_handle()
    if (!checking()) {
      this.keyboard.focus()
      cx.spawn(async cx => {
        for (;;) {
          const command = await nextCommand()
          if (command === 'resume' && !route?.session) {
            this.keyboard.focus()
            cx.notify()
          } else if (command === 'previous' || command === 'next') {
            this.navigate(command === 'previous' ? 'left' : 'right', cx)
          }
        }
      })
      cx.timer.every(30000, cx => {
        if (this.showingWait && !route?.session && window()?.visible) cx.notify()
      })
    }
  }

  async close() {
    this.nextFrame?.cancel()
    this.rain?.stop()
    this.detailTimer?.cancel()
    this.exitTimer?.cancel()
    this.stopTracking?.()
    if (this.workspace) {
      this.workspace.closed = true
      this.workspace.timeout?.cancel()
    }
    this.stopUsage?.()
    this.alertBar?.stop()
    if (this.navigation) closeBar(this.navigation, this.overlay)
  }

  // Consume every input, but let one pending paint show the latest position.
  requestFrame(cx) {
    if (this.framePending) return
    this.framePending = true
    cx.notify()
  }

  select(before, cx) {
    if (this.input.current === before) return this.requestFrame(cx)
    const id = this.input.current.id
    run('space.select', { id })
    // Herdr focuses the selected space's pane after this handler returns.
    cx.timer.after(0, () => {
      if (this.input.current?.id === id && !this.input.session && !route?.session) this.keyboard.focus()
    })
  }

  navigate(keystroke, cx) {
    const before = this.input.current
    if (!before || !this.input.key(keystroke)) return false
    this.rebound?.cancel()
    this.select(before, cx)
    return true
  }

  enter(point, cx) {
    this.input.cancel()
    if (!point.node.address) {
      openSession(point.node, cx)
      return this.requestFrame(cx)
    }
    this.input.session = true
    const open = cx => {
      this.entering = null
      this.input.session = openSession(point.node, cx, undefined, opened => {
        this.input.session = opened
        if (!opened) this.input.zoom = null
      })
      if (!this.input.session) this.input.zoom = null
      cx.notify()
    }
    if (this.input.reduced) return open(cx)
    this.entering = point
    this.input.zoom = point.node
    cx.notify()
    // GPUI animates the reveal. Re-read the target only when ready to focus.
    cx.timer.after(340, cx => {
      if (this.entering === point && route && !route.session) open(cx)
    })
  }

  interact(root, zoom, cx) {
    const controls = this.input
    const press = (event, cx, points) => {
      if (controls.session || !event.local_position) return
      cx.stop_propagation()
      this.keyboard.focus()
      this.rebound?.cancel()
      const { x, y } = event.local_position
      // The globe can be moving. Keep its origin from the press so window
      // moves and releases stay in the coordinate system of the hit target.
      this.origin = { x: event.position.x - x, y: event.position.y - y }
      controls.press({ x: x / zoom, y: y / zoom }, points)
      this.requestFrame(cx)
    }
    const local = ({ position }) => ({
      x: (position.x - this.origin.x) / zoom,
      y: (position.y - this.origin.y) / zoom,
    })
    root.track_focus(this.keyboard)
      .on_key_down(({ keystroke }, cx) => {
        if (this.navigate(keystroke, cx)) cx.stop_propagation()
      })
      .on_mouse_down('left', (event, cx) => press(event, cx))
      .on_window_mouse_move((event, cx) => {
        if (!controls.drag) return
        if (event.pressed_button !== 'left') controls.cancel()
        else if (!controls.move(local(event))) return
        this.requestFrame(cx)
      })
      .on_window_mouse_up('left', (event, cx) => {
        if (!controls.drag) return
        const { current: before, drag } = controls
        const point = controls.release(local(event))
        tapGlobe(drag, before.id)
        if (point) return this.enter(point, cx)
        this.select(before, cx)
      })
      .on_pinch((_, cx) => {
        const preview = controls.preview
        controls.pinch()
        cx.stop_propagation()
        if (preview !== controls.preview) this.requestFrame(cx)
      })
      .on_scroll_wheel((event, cx) => {
        const before = controls.current, offset = controls.preview
        controls.wheel(event)
        this.rebound?.cancel()
        if (controls.preview && !controls.drag) {
          // Devices reporting only "moved" need an end-of-input signal.
          this.rebound = cx.timer.after(100, cx => {
            controls.cancel()
            this.requestFrame(cx)
          })
        }
        if (before !== controls.current || offset !== controls.preview) this.select(before, cx)
        if (event.delta.x) cx.stop_propagation()
      })
    if (controls.drag?.inside) root.cursor_grabbing()
    const rain = this.rain.layers(controls.frame, controls.reduced, cx)
    return scene(root, controls, this.slots, press, rain)
  }

  // No further hook is required for a response to age out. The bar and
  // globe have separate render contexts and must agree at the same deadline.
  scheduleExit(map, now, cx) {
    let next = Infinity
    for (const space of map) {
      for (const node of space.nodes) if (node.fadeAt < next) next = node.fadeAt
      if (this.input && !layoutOptions().reduce_motion && space.active) {
        for (const trail of space.trails) {
          if (trail.kind === 'search' || trail.kind === 'execute') {
            const end = trail.at + activityDuration(trail.kind)
            if (end > now && end < next) next = end
          }
        }
      }
    }
    if (next === this.exitAt) return
    this.exitAt = next
    this.exitTimer?.cancel()
    if (!Number.isFinite(next) || checking()) return
    this.exitTimer = cx.timer.after(Math.max(1, next - now), cx => {
      this.exitAt = undefined
      if ((!this.input || !route?.session) && window()?.visible) cx.notify()
    })
  }

  render(cx) {
    setLanguage(layoutOptions().language)
    if (this.workspace) return this.workspace.render(cx)
    if (this.toast) return agentToast(this.toast) ? div() : toast(this.toast, this)
    this.framePending = false
    const started = Date.now()
    if (this.input && this.feed !== route?.feed) {
      this.stopTracking?.()
      this.feed = route?.feed
      this.stopTracking = this.feed?.subscribe(cx, () => !route?.session)
    }
    if (this.input && route?.session) {
      this.rain.stop()
      return div()
    }
    const live = snapshot(this.navigation)
    const { map } = live
    this.scheduleExit(map, started, cx)
    const current = map.find(space => space.active) ?? map[0]
    const colors = theme()
    const root = div().id('root').size_full().relative().overflow_hidden().bg(colors.canvas).text_color(colors.foreground)
      .on_size_change((size, cx) => {
        this.size = size
        cx.notify()
      })
    const zoom = settings().zoom || 1
    const width = this.size ? this.size.width / zoom : 1240
    const height = this.size ? this.size.height / zoom : 734
    if (props()?.part === 'bar') {
      bar(root, map, current, width, sessionHeader(live, this.overlay), this.navigation?.usage.rows, live.tracking, route?.closing)
      if (this.alertBar && (this.overlay || null) === (route?.overlay || null)) {
        return this.alertBar.render(root, live, width, cx)
      }
      this.alertBar?.stop()
      return root
    }
    setAgentOrder(map.flatMap(space => space.nodes.map(node => node.address).filter(Boolean)))
    if (route) {
      this.input.views = route.views
      if (route.closing !== current?.id) route.closing = null
    }
    this.showingWait = current?.nodes.some(n => n.status === 'blocked' && n.since)
    for (const id of this.slots.keys()) {
      if (!map.some(s => s.id === id)) this.slots.delete(id)
    }
    const reading = route?.details
    const removed = reading && !map.some(s => s.id === reading.target.space)
    const details = reading && (removed || reading.target.space === current?.id) ? reading : null
    // Closing the shown workspace moves input to Herdr's replacement pane.
    // Take it back, and keep any open details readable.
    if (this.input.current && !map.some(s => s.id === this.input.current.id)) run('agent-map.resume')
    const panel = details ? Math.min(320, Math.max(180, Math.round(width * 0.34))) : 0
    const frame = viewport(width - panel, height)
    if (details) frame.windowWidth = width
    this.input.update(map, frame, {
      session: !!(route?.session || this.entering), reduced: layoutOptions().reduce_motion, active: window()?.active,
    })
    if (route?.returning) {
      this.input.zoom = route.returning.reveal
      route.returning = false
      this.entering = null
      this.input.session = false
      cx.timer.after(0, cx => {
        if (!route || route.session || this.entering) return
        this.keyboard.focus()
        this.input.zoom = null
        cx.notify()
      })
    }
    if (details) {
      const graph = div().absolute().left(0).top(0).w(width - panel).h_full().overflow_hidden()
      this.interact(graph, zoom, cx)
      root.child(graph)
      root.child(detailsPanel(details, panel, width, height, cx => {
        route?.closeDetails()
        this.keyboard.focus()
        cx.notify()
      }))
      if (!checking() && !details.ended && !this.detailTimer && window()?.visible) {
        this.detailTimer = cx.timer.after(1000, cx => {
          this.detailTimer = null
          if (route?.details && !route.session && window()?.visible) this.requestFrame(cx)
        })
      }
    } else this.interact(root, zoom, cx)
    // GPUI transitions cannot scale painted paths. Only drive the visible,
    // moving projection, counting time already spent building this frame.
    if ((this.input.motion?.slide || this.input.animating) && !this.nextFrame && window()?.visible) {
      const delay = Math.max(1, 16 - (Date.now() - started))
      this.nextFrame = cx.timer.after(delay, cx => {
        this.nextFrame = null
        if ((this.input.motion?.slide || this.input.animating) && !route?.session && window()?.visible) this.requestFrame(cx)
      })
    }
    return root
  }
}
