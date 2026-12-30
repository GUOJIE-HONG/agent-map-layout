import { View, div } from 'gpui-kit'
import { spaces, agents, terminals, props, settings, window, checking } from 'herdr'
import { buildMap } from './graph.js'
import { bar } from './chrome.js'
import { viewport } from './projection.js'
import { scene } from './globe.js'

export default class AgentMap extends View {
  init(_props, cx) {
    this.slots = new Map()
    if (!checking() && props()?.part !== 'bar') {
      cx.timer.every(30000, cx => {
        if (this.showingWait && window()?.visible) cx.notify()
      })
    }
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
    return scene(root, map, current, viewport(width, height), this.slots)
  }
}
