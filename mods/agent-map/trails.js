import { div, PathBuilder } from 'gpui-kit'
import { activityDuration } from './tracking.js'

function circle(x, y, r, opacity) {
  return div().absolute().left(x - r).top(y - r).size(2 * r).rounded(r).opacity(opacity)
}

function stroke(path, color, opacity) {
  const alpha = Math.round(opacity * 255).toString(16).padStart(2, '0')
  return globalThis.window.paint_path(path.build(), color + alpha).absolute().inset_0()
}

function sparks(result, { x, y, r }, span, inward, progress, opacity) {
  const radius = r + (inward ? 1 - progress : progress) * span
  const tail = inward ? 11 : -11
  const path = PathBuilder.stroke(2)
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI * i / 3 + (inward ? 0.24 : 0.72)
    const dx = Math.cos(angle), dy = Math.sin(angle)
    const px = x + radius * dx, py = y + radius * dy
    path.move_to(px + tail * dx, py + tail * dy).line_to(px, py)
    result.push(circle(px, py, 3, opacity).bg(inward ? '#BFFFF2' : '#E1FF80'))
  }
  result.push(stroke(path, inward ? '#47F6D2' : '#C4F862', opacity * 0.62))
}

function flow(result, from, to, beam, progress, opacity) {
  const dx = to.x - from.x, dy = to.y - from.y
  const x = from.x + dx * progress, y = from.y + dy * progress
  if (beam) {
    const path = PathBuilder.stroke(3).move_to(from.x, from.y).line_to(x, y)
    result.push(stroke(path, '#ADFFD5', opacity))
  } else {
    for (let i = 1; i <= 3 && progress > i * 0.05; i++) {
      result.push(circle(x - dx * i * 0.05, y - dy * i * 0.05, 4 - i, opacity).bg('#8FFFE2'))
    }
  }
  result.push(circle(x, y, 8, opacity * 0.3).bg('#5BFFAD'), circle(x, y, 4, opacity).bg('#E6FFF4'))
}

export function lights(trails, byKey, frame) {
  const result = []
  for (const { source, target, kind, progress } of trails) {
    // Workspace-only activity belongs to the rim, even with a single core.
    const point = target === null ? { x: frame.x, y: frame.y, r: frame.radius * 0.83 } : byKey.get(target)
    if (!point) continue
    const opacity = Math.min(1, (1 - progress) * 3)
    const { x, y, r } = point
    const span = target === null ? frame.radius * 0.14 : Math.min(75, frame.radius * 0.26)
    if (source) {
      const from = byKey.get(source)
      if (from) flow(result, from, point, kind === 'delegate', progress, opacity)
    } else if (kind === 'search') {
      // GPUI owns the fixed-centre pulses until the activity expires.
      const radius = r + 10 + span
      const motion = { from: 2 * (r + 10 + span * 0.3), to: 2 * radius, period: activityDuration(kind) }
      result.push(circle(x, y, radius, 1).flex().items_center().justify_center()
        .child(div().size(2 * radius).rounded(radius).border(2).border_color('#74FFAA')
          .loop('width', motion).loop('height', motion)))
    } else if (kind === 'execute') {
      result.push(circle(x, y, r + 12, 1)
        .loop('opacity', { from: 0.15, to: 1, period: activityDuration(kind) })
        .border(5).border_color('#CCF6FF').bg(target === null ? '#73E8FF12' : '#73E8FF60'))
    } else if (kind === 'read' || kind === 'write') {
      sparks(result, { x, y, r: r + 7 }, span, kind === 'read', progress, opacity)
    }
  }
  return result
}
