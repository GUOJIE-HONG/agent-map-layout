import { agents, closeOverlay, focused, machines, notify, openOverlay, run, spaces, terminals } from 'herdr'
import { appHome, checking, exec, home, readTextFile, shared, window } from 'herdr'
import { tracking as readActivity } from './tracking-feed.js'
import { buildMap } from './graph.js'
import { SessionRoute } from './session.js'
import { UsageFeed } from './usage-feed.js'

// Herdr shares this module across views. Only the permanent bar owns the
// live route and feed. A timestamp alone survives a layout switch so an
// already launched helper cannot be started again within five minutes.
export let route
let lastAttempt = 0

export function startNavigation(cx) {
  if (route) closeBar(route)
  route = new SessionRoute()
  route.usage = new UsageFeed({ appHome, checking, exec, home, readTextFile, shared, window })
  route.usage.tried = lastAttempt
  route.stopUsage = route.usage.watch(cx)
  return route
}

export function snapshot() {
  const live = terminals()
  const now = Date.now()
  const tracking = readActivity(live, now)
  const map = buildMap({ spaces: spaces(), agents: agents(), terminals: live, tracking, now })
  const data = { map, tracking, terminals: live, machines: machines(), now }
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
  if (!route) return false
  const { session, details, space, warning } = route.open(target, snapshot())
  if (warning) {
    // Restore a focused notification's source before drawing the warning above it.
    onUnavailable?.()
    warn(warning)
    return false
  }
  if (details) {
    const view = route.views.get(space.id)
    if (view) view.selected = details.target
    showMap({ space })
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
  if (session.kind !== 'terminal') run('agent.focus', { terminal: session.address })
  return true
}

function showMap({ space, warning, reveal }) {
  route.returning = { reveal }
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
    lastAttempt = owner.usage.tried
    owner.stopUsage?.()
    dismiss()
    route = undefined
  } else if (route.overlay === overlay && route.session) {
    // Herdr can close a terminal overlay before publishing its final status.
    route.overlay = null
    showMap(route.back(snapshot(), '這個 session 已結束或連線中斷。'))
  }
}
