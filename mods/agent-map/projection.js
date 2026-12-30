const clamp = (value, lo, hi) => Math.max(lo, Math.min(value, hi))

export function viewport(width, height) {
  const y = Math.max(0, (height - 68) / 2)
  const radius = Math.max(1, Math.min(y - 19, width * (width < 760 ? 0.338 : 0.255)))
  return { width, height, x: width / 2, y, radius }
}

// Keep roots near the centre. Fan each branch towards its side of the globe,
// retaining previous slots so that a status change never moves a sibling.
export function arrange(nodes, previous = new Map()) {
  const roots = nodes.filter(n => !n.parent)
  const coords = new Map()
  const columns = Math.min(roots.length, Math.ceil(Math.sqrt(roots.length * 1.6)))
  const rows = Math.ceil(roots.length / columns)
  const step = Math.min(0.53, 1.15 / Math.max(columns - 1, rows - 1))
  roots.forEach((n, i) => {
    const row = Math.floor(i / columns)
    const count = Math.min(roots.length - row * columns, columns)
    const x = (i % columns - (count - 1) / 2) * step
    const y = (row - (rows - 1) / 2) * step
    coords.set(n.address, { x, y, z: 0, angle: Math.atan2(y, x), depth: 0 })
  })
  for (const n of nodes) {
    const old = previous.get(n.address)
    if (n.parent && old?.parent === n.parent) coords.set(n.address, old)
  }
  // buildMap orders parents before their children, including children without panes.
  for (const n of nodes) {
    if (coords.has(n.address)) continue
    const parent = coords.get(n.parent)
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
    coords.set(n.address, best)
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
  const roots = nodes.filter(n => !n.parent).length
  const { radius } = frame
  const coreSize = clamp(radius * (roots < 3 ? 0.14 : 0.22 / Math.sqrt(roots)), 12, 51)
  return nodes.map(node => {
    const p = coords.get(node.address)
    // A row of roots seen edge-on would collapse into a single hit target.
    // Keep that central row facing the viewer as its branches turn in depth.
    if (!node.parent) return { node, x: frame.x + p.x * radius, y: frame.y + p.y * radius, z: 0, r: coreSize }
    const { x, y, z } = rotate(p)
    const size = radius * 0.063 * (1 + z * 0.75) + (node.status === 'blocked' ? 6 : 0)
    const r = clamp(size, 8, Math.min(32, coreSize * 0.8))
    return { node, x, y, z, r }
  }).sort((a, b) => a.z - b.z)
}

// Inset the anchors so the outer glyphs of each tile meet the lit rim.
// The visible hemisphere ends where a camera ray is tangent to the sphere.
const shell = 0.967 / Math.sqrt(1 + perspective * perspective)
const horizon = perspective * shell * shell

// Each small three-column strand has a fixed 3D anchor. Six successive
// tiles form one 18-character cycle (see tools/Textures.swift).
const spacing = Math.PI / 24
function meridians() {
  let seed = 139
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const marks = []
  for (let i = 0; i < 48; i++) {
    const angle = i * spacing, offset = (random() - 0.5) * 0.6
    const phase = Math.floor(random() * 6)
    for (let row = 1; row < 24; row++) {
      const latitude = (row + offset - 12) * spacing
      const ring = shell * Math.cos(latitude)
      if (random() > ring + 0.08) continue
      marks.push({
        x: Math.sin(angle) * ring, y: shell * Math.sin(latitude), z: Math.cos(angle) * ring,
        id: marks.length, tile: i % 2 * 6 + (row + phase) % 6,
      })
    }
  }
  return marks
}

const marks = meridians()

export function projectSurface(frame, view) {
  const rotate = camera(frame, view)
  const visible = []
  for (const mark of marks) {
    const point = rotate(mark, horizon)
    if (!point) continue
    const { x, y, z, scale } = point
    const size = scale * spacing * (0.6 + z * 0.4)
    visible.push({ id: mark.id, x, y, z, size, tile: mark.tile })
  }
  return visible.sort((a, b) => a.z - b.z)
}
