import { agents, closeOverlay, focused, machines, notify, openOverlay, run, spaces, terminals } from 'herdr'
import { buildMap } from './graph.js'
import { SessionRoute } from './session.js'

// The map, title bars and notifications are copies of one mod. The layout's
// permanent bar owns the route. Nothing about the active session is persisted.
export let route

export function startNavigation() {
  route = new SessionRoute()
  return route
}

export function snapshot() {
  const live = terminals()
  const map = buildMap({ spaces: spaces(), agents: agents(), terminals: live })
  const data = { map, terminals: live, machines: machines() }
  return route ? route.observe(data) : data
}

function warn(warning) {
  notify({ title: warning, level: 'warning' })
}

function dismiss() {
  const id = route.overlay
  route.overlay = null
  if (id) closeOverlay(id)
}

// Both node clicks and explicit notification actions supply the original node.
export function openSession(target, onUnavailable) {
  const { session, space, warning } = route.open(target, snapshot())
  if (warning) {
    // Restore a focused notification's source before drawing the warning above it.
    onUnavailable?.()
    warn(warning)
    return false
  }
  // Herdr's { agent: 'focused' } block can silently fall back to another
  // agent. A dialog containing the exact live terminal closes on exit instead.
  dismiss()
  route.overlay = openOverlay({
    kind: 'dialog', modal: true, frame: 'none', width: 1, height: 1,
    layout: {
      type: 'column', resizable: false,
      children: [
        { type: 'block', size: { px: 76 }, window_drag: true,
          content: { mod: 'agent-map', props: { part: 'bar' } } },
        { type: 'block', content: { terminal: session.address } },
      ],
    },
  })
  // With the dialog already holding the keyboard, update the underlying
  // workspace and agent selection without handing input to a model pane.
  if (!space.active) run('space.select', { id: space.id })
  run('agent.focus', { terminal: session.address })
  return true
}

function showMap({ space, warning }) {
  route.returning = true
  dismiss()
  if (space && !space.active) run('space.select', { id: space.id })
  run('agent-map.resume')
  if (warning) warn(warning)
}

export function back() {
  if (route?.session) showMap(route.back(snapshot()))
}

export function sessionHeader(live, overlay) {
  const focus = focused()
  if (overlay) {
    if (route?.overlay !== overlay || !route?.session) return closeOverlay(overlay)
    const space = live.map.find(s => s.id === route.session.space)
    if (space) return { session: route.session, space }
  } else if (route?.session) {
    const result = route.check(live, focus)
    if (result.warning) showMap(result)
  }
}

export function closeBar(owner, overlay) {
  if (owner !== route || !route) return
  if (!overlay) {
    dismiss()
    route = undefined
  } else if (route.overlay === overlay && route.session) {
    // Herdr can close a terminal overlay before publishing its final status.
    route.overlay = null
    showMap(route.back(snapshot(), '這個 session 已結束或連線中斷。'))
  }
}
