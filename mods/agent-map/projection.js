import { isCore, nodeKey } from './graph.js'

const clamp = (value, lo, hi) => Math.max(lo, Math.min(value, hi))

export function viewport(width, height) {
  // Herdr may place an update banner in the lower-right corner on launch.
  const inset = width < 950 ? 50 : 0
  const y = Math.max(0, (height - 68 - inset) / 2)
  const radius = Math.max(1, Math.min(y - 19, width * (width < 760 ? 0.338 : 0.255)))
  return { width, height, x: width / 2, y, radius, inset }
}

// Keep roots near the centre. Fan each branch towards its side of the globe,
// retaining previous slots so that a status change never moves a sibling.
export function arrange(nodes, previous = new Map()) {
  const roots = nodes.filter(isCore)
  const coords = new Map()
  const columns = Math.min(roots.length, Math.ceil(Math.sqrt(roots.length * 1.6)))
  const rows = Math.ceil(roots.length / columns)
  const step = Math.min(0.53, 1.15 / Math.max(columns - 1, rows - 1))
  roots.forEach((n, i) => {
    const row = Math.floor(i / columns)
    const count = Math.min(roots.length - row * columns, columns)
    const x = (i % columns - (count - 1) / 2) * step
    const y = (row - (rows - 1) / 2) * step
    coords.set(nodeKey(n), { x, y, z: 0, angle: Math.atan2(y, x), depth: 0 })
  })
  for (const n of nodes) {
    const old = previous.get(nodeKey(n))
    if (!isCore(n) && old && (n.kind === 'internal' || old.parent === n.parent)) {
      coords.set(nodeKey(n), old.parent === n.parent ? old : { ...old, parent: n.parent })
    }
  }
  // buildMap orders parents before their children, including children without panes.
  for (const n of nodes) {
    if (coords.has(nodeKey(n))) continue
    const parent = coords.get(n.parent) ?? { depth: 0 }
    const depth = parent.depth + 1
    const r = depth === 1 ? 0.70 : Math.min(0.91, 0.76 + depth * 0.05)
    const front = coords.size % 3 !== 0
    const z = (front ? 0.33 : -0.5) * (depth === 1 ? 1 : 0.63)
    const preferred = parent.x || parent.y ? parent.angle : -2.51
    let best, score = -Infinity
    for (let i = 0; i < 48; i++) {
      const angle = preferred + i * Math.PI / 24
      const x = r * Math.cos(angle), y = r * Math.sin(angle)
      let clearance = Infinity
      for (const p of coords.values()) clearance = Math.min(clearance, Math.hypot(x - p.x, y - p.y))
      const alignment = Math.cos(angle - preferred)
      const weight = depth > 1 ? 0.85 : roots.length > 1 ? 0.51 : 0.01
      const value = Math.min(clearance, 0.82) + alignment * weight
        - (depth === 1 ? 0.12 * Math.cos(4 * angle) : 0)
      if (value > score) {
        best = { x, y, z, angle, depth, parent: n.parent }
        score = value
      }
    }
    coords.set(nodeKey(n), best)
  }
  return coords
}

const perspective = 0.16

// All coordinates are logical GPUI pixels relative to the map block.
function camera(frame, { yaw = 0, pitch = 0 } = {}) {
  const ca = Math.cos(yaw), sa = Math.sin(yaw), cb = Math.cos(pitch), sb = Math.sin(pitch)
  return (p, horizon = -Infinity) => {
    const u = p.x * ca + p.z * sa, t = p.z * ca - p.x * sa
    const v = p.y * cb + t * sb, z = t * cb - p.y * sb
    if (z < horizon) return
    const scale = frame.radius / (1 - z * perspective)
    return { x: frame.x + u * scale, y: frame.y + v * scale, z, scale }
  }
}

export function project(nodes, coords, frame, view) {
  const rotate = camera(frame, view)
  const roots = nodes.filter(isCore).length
  const { radius } = frame
  const coreSize = clamp(radius * (roots < 3 ? 0.14 : 0.22 / Math.sqrt(roots)), 12, 51)
  return nodes.map(node => {
    const p = coords.get(nodeKey(node))
    // A row of roots seen edge-on would collapse into a single hit target.
    // Keep that central row facing the viewer as its branches turn in depth.
    if (isCore(node)) return { node, interactive: true, opacity: 1, x: frame.x + p.x * radius, y: frame.y + p.y * radius, z: 0, r: coreSize }
    const { x, y, z } = rotate(p)
    const size = radius * 0.063 * (1 + z * 0.75) + (node.status === 'blocked' ? 6 : 0)
    const r = clamp(size, 8, Math.min(32, coreSize * 0.8))
    return { node, x, y, z, r, interactive: node.opacity == null, opacity: node.opacity ?? 1 }
  }).sort((a, b) => a.z - b.z)
}

// Inset the anchors so the outer glyphs of each tile meet the lit rim.
// The visible hemisphere ends where a camera ray is tangent to the sphere.
const shell = 0.947 / Math.sqrt(1 + perspective * perspective)
const horizon = perspective * shell * shell

// Each six-column strand has a fixed 3D anchor. Three successive
// tiles form one 18-character cycle (see tools/Textures.swift).
const spacing = Math.PI / 12
function meridians() {
  let seed = 139
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const marks = []
  const columns = Array.from({ length: 24 }, () => ({
    offset: (random() - 0.5) * 0.18, phase: Math.floor(random() * 3),
  }))
  for (let row = 0; row <= 12; row++) {
    // Keep the middle columns aligned, but space the polar anchors evenly.
    const count = clamp(Math.round(26 * Math.cos((row - 6) * spacing)), 1, columns.length)
    for (let i = 0; i < count; i++) {
      const { offset, phase } = columns[i]
      const angle = i * Math.PI * 2 / count
      const latitude = (row + (count === 1 ? 0 : offset) - 6) * spacing
      const ring = shell * Math.cos(latitude)
      marks.push({
        x: Math.sin(angle) * ring, y: shell * Math.sin(latitude), z: Math.cos(angle) * ring,
        id: marks.length, tile: i % 4 * 3 + (row + phase) % 3,
      })
    }
  }
  return marks
}

const marks = meridians()
const projected = new WeakMap()

// Page motion changes centre and radius, never the orientation or depth order.
// Cache only unit-sphere geometry, since GPUI elements belong to one render.
function unitSurface(view) {
  const previous = projected.get(view)
  if (previous && previous.yaw === view.yaw && previous.pitch === view.pitch) return previous.ink
  const rotate = camera({ x: 0, y: 0, radius: 1 }, view)
  const ink = []
  for (const mark of marks) {
    const point = rotate(mark, horizon)
    if (!point) continue
    const { x, y, z, scale } = point
    const size = scale * spacing * (0.53 + z * 0.51)
    // Fit the outermost glyphs, including diagonal corners, inside the rim.
    const margin = size * 0.45
    const extent = Math.max(1, Math.hypot(Math.abs(x) + margin, Math.abs(y) + margin))
    // Keep the centre dim for labels, then fade out at the actual horizon.
    const opacity = Math.min(1, (1.13 - z) * 1.25, (z - horizon) * 11)
    ink.push({ id: mark.id, x: x / extent, y: y / extent, z, size: size / extent, tile: mark.tile, opacity })
  }
  ink.sort((a, b) => a.z - b.z)
  projected.set(view, { yaw: view.yaw, pitch: view.pitch, ink })
  return ink
}

export function projectSurface(frame, view = {}) {
  const visible = []
  for (const mark of unitSurface(view)) {
    const x = frame.x + mark.x * frame.radius
    const y = frame.y + mark.y * frame.radius
    const size = mark.size * frame.radius
    if (x + size / 2 <= 0 || x - size / 2 >= frame.width ||
        y + size / 2 <= 0 || y - size / 2 >= frame.height) continue
    visible.push({ id: mark.id, x, y, z: mark.z, size, tile: mark.tile, opacity: mark.opacity })
  }
  return visible
}
