import { appHome, checking, readTextFile, shared, window } from 'herdr'
import { readTracking, trackingSnapshot } from './tracking.js'

// Every view keeps its own GPUI context. The permanent bar reads once for
// the map and session bar together. Hooks keep collecting without any view.
const listeners = new Set()
let active

export function tracking(terminals, now) {
  const snapshot = trackingSnapshot(active?.state ?? {}, terminals, now)
  snapshot.loaded = !!active?.state
  return snapshot
}

export function watchTracking(cx, owner = false) {
  if (checking()) return
  if (!owner) {
    const view = {}
    listeners.add(view)
    cx.spawn(async cx => {
      while (listeners.has(view)) {
        await new Promise(resolve => { view.wake = resolve })
        if (listeners.has(view) && window()?.visible) cx.notify()
      }
    })
    return () => {
      listeners.delete(view)
      view.wake?.()
    }
  }

  const current = active = {}
  const dir = appHome() + '/agent-map-tracking/'
  const refresh = (cx, initial = false) => {
    if (current !== active || current.pending || shared('layout') !== 'agent-map') return
    if (!initial && !window()?.visible) return
    current.pending = true
    cx.spawn(async cx => {
      const state = await readTracking(tool => readTextFile(dir + tool + '.json'))
      current.pending = false
      if (current !== active || shared('layout') !== 'agent-map') return
      const value = JSON.stringify(state)
      if (value === current.value) return
      current.state = state
      current.value = value
      if (!window()?.visible) return
      cx.notify()
      for (const view of listeners) view.wake?.()
    })
  }
  refresh(cx, true)
  const timer = cx.timer.every(250, cx => refresh(cx))
  return () => {
    timer.cancel()
    if (active === current) active = null
  }
}
