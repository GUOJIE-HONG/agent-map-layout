import { buildMap } from '../mods/agent-map/graph.js'
import { recordHook, trackingSnapshot } from '../mods/agent-map/tracking.js'

export function replayTracking(spaces, defaults) {
  const state = {}
  return {
    state,
    emit(terminal, at, event) {
      recordHook(state, terminal.program.key, terminal, event, at)
    },
    snapshot(now, terminals = defaults, agents = []) {
      const tracking = trackingSnapshot(state, terminals, now)
      const map = buildMap({ spaces, agents, terminals, tracking, now })
      return { map, tracking, terminals, now }
    },
  }
}
