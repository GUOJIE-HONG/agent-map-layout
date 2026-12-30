import { appHome, checking, readTextFile, shared, window } from 'herdr'
import { readTracking, trackingSnapshot } from './tracking.js'

export function tracking(terminals, now, feed) {
  const snapshot = trackingSnapshot(feed?.state ?? {}, terminals, now)
  snapshot.loaded = !!feed?.state
  return snapshot
}

// A permanent bar owns one feed. Each subscriber wakes in its own GPUI task.
export class TrackingFeed {
  constructor() {
    this.listeners = new Set()
    this.dir = appHome() + '/agent-map-tracking/'
  }

  subscribe(cx, visible) {
    if (checking()) return
    const view = {}
    this.listeners.add(view)
    cx.spawn(async cx => {
      while (this.listeners.has(view)) {
        await new Promise(resolve => { view.wake = resolve })
        if (this.listeners.has(view) && window()?.visible && visible()) cx.notify()
      }
    })
    return () => {
      this.listeners.delete(view)
      view.wake?.()
    }
  }

  async refresh() {
    const request = this.latest = {}
    const state = await readTracking(tool => readTextFile(this.dir + tool + '.json'))
    if (this.latest !== request || this.closed) return false
    const value = JSON.stringify(state)
    if (this.value !== value) {
      this.state = state
      this.value = value
      for (const view of this.listeners) view.wake?.()
    }
    return true
  }

  watch(cx) {
    if (checking()) return
    const refresh = (cx, initial = false) => {
      if (this.verifying || this.pending || this.closed || shared('layout') !== 'agent-map') return
      if (!initial && !window()?.visible) return
      this.pending = true
      cx.spawn(async () => {
        try { await this.refresh() } finally { this.pending = false }
      })
    }
    this.subscribe(cx, () => true)
    refresh(cx, true)
    const timer = cx.timer.every(250, cx => refresh(cx))
    return () => {
      this.closed = true
      timer.cancel()
      for (const view of this.listeners) view.wake?.()
      this.listeners.clear()
    }
  }
}
