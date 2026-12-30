import { View, div } from 'gpui-kit'
import { spaces, agents, terminals, props, settings, window, checking, layoutOptions, nextCommand, run } from 'herdr'
import { buildMap } from './graph.js'
import { bar } from './chrome.js'
import { viewport } from './projection.js'
import { scene } from './globe.js'
import { MapInput } from './gestures.js'

export default class AgentMap extends View {
  init(_props, cx) {
    if (props()?.part === 'bar') return
    this.slots = new Map()
    this.input = new MapInput()
    this.keyboard = cx.focus_handle()
    if (!checking()) {
      this.keyboard.focus()
      cx.spawn(async cx => {
        for (;;) {
          const command = await nextCommand()
          if (command === 'previous' || command === 'next') {
            this.navigate(command === 'previous' ? 'left' : 'right', cx)
          }
        }
      })
      cx.timer.every(30000, cx => {
        if (this.showingWait && window()?.visible) cx.notify()
      })
    }
  }

  select(before, cx) {
    if (this.input.current === before) return cx.notify()
    const id = this.input.current.id
    run('space.select', { id })
    // Herdr focuses the selected space's pane after this handler returns.
    cx.timer.after(0, () => {
      if (this.input.current?.id === id && !this.input.session) this.keyboard.focus()
    })
  }

  navigate(keystroke, cx) {
    const before = this.input.current
    if (!before || !this.input.key(keystroke)) return false
    this.select(before, cx)
    return true
  }

  interact(root, zoom) {
    const controls = this.input
    const press = (event, cx, points) => {
      if (!event.local_position) return
      cx.stop_propagation()
      this.keyboard.focus()
      this.rebound?.cancel()
      const { x, y } = event.local_position
      // The globe can be moving. Keep its origin from the press so window
      // moves and releases stay in the coordinate system of the hit target.
      this.origin = { x: event.position.x - x, y: event.position.y - y }
      controls.press({ x: x / zoom, y: y / zoom }, points)
      cx.notify()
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
        if (event.pressed_button === 'left') controls.move(local(event))
        else controls.cancel()
        cx.notify()
      })
      .on_window_mouse_up('left', (event, cx) => {
        if (!controls.drag) return
        const before = controls.current
        controls.release(local(event))
        this.select(before, cx)
      })
      .on_pinch((_, cx) => {
        controls.pinch()
        cx.stop_propagation()
        cx.notify()
      })
      .on_scroll_wheel((event, cx) => {
        const before = controls.current, offset = controls.preview
        controls.wheel(event)
        this.rebound?.cancel()
        if (controls.preview && !controls.drag) {
          // Devices reporting only "moved" need an end-of-input signal.
          this.rebound = cx.timer.after(100, cx => {
            controls.cancel()
            cx.notify()
          })
        }
        if (before !== controls.current || offset !== controls.preview) this.select(before, cx)
        if (event.delta.x) cx.stop_propagation()
      })
    if (controls.drag?.inside) root.cursor_grabbing()
    return scene(root, controls, this.slots, press)
  }

  render() {
    const map = buildMap({ spaces: spaces(), agents: agents(), terminals: terminals() })
    const current = map.find(space => space.active) ?? map[0]
    const root = div().id('root').size_full().relative().overflow_hidden().bg('#000704').text_color('#EDFFF3')
      .on_size_change((size, cx) => {
        this.size = size
        cx.notify()
      })
    const zoom = settings().zoom || 1
    const width = this.size ? this.size.width / zoom : 1240
    const height = this.size ? this.size.height / zoom : 734
    if (props()?.part === 'bar') return bar(root, map, current, width)
    this.showingWait = current?.nodes.some(n => n.status === 'blocked' && n.since)
    for (const id of this.slots.keys()) {
      if (!map.some(s => s.id === id)) this.slots.delete(id)
    }
    this.input.update(map, viewport(width, height), {
      reduced: layoutOptions().reduce_motion, active: window()?.active,
    })
    return this.interact(root, zoom)
  }
}
