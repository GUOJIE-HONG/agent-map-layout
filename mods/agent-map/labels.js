import { div, image } from 'gpui-kit'
import { isCore, nodeKey, numberedRole } from './graph.js'
import { noticeFrame } from './alerts.js'

const statuses = { working: '執行中', blocked: '需要處理', done: '已完成', idle: '閒置', unknown: '尚無狀態' }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))

function statusText({ status, since, stoppedAt }) {
  if (stoppedAt != null) return '回應結束'
  if (status !== 'blocked' || !Number.isFinite(since) || since <= 0) return statuses[status]
  const minutes = Math.floor((Date.now() - since) / 60000)
  if (minutes < 0) return statuses.blocked
  const duration = minutes >= 60 ? Math.floor(minutes / 60) + ' 小時' : minutes < 1 ? '未滿 1 分鐘' : minutes + ' 分鐘'
  return statuses.blocked + ' · ' + duration
}

// GPUI reports layout after drawing. Estimate each line's width before placing it,
// allowing one em per CJK glyph and a little slack for proportional Latin text.
function measure(text, size) {
  let units = 0
  for (const c of text) units += c > '\xff' ? 1.01 : /[il.,' ]/.test(c) ? 0.34 : /[WM]/.test(c) ? 0.95 : 0.61
  return Math.ceil(units * size) + 6
}

function place(point, w, h, frame, taken, notice) {
  const { x, y, r, node } = point
  const gap = r + (isCore(node) || node.status === 'blocked' ? 15 : 10)
  const right = [x + gap, y - h / 2, 'left'], left = [x - gap - w, y - h / 2, 'right']
  const below = [x - w / 2, y + gap, 'center'], above = [x - w / 2, y - h - gap, 'center']
  const choices = !isCore(node)
    ? [x > frame.x ? right : left, y > frame.y ? below : above, y > frame.y ? above : below, x > frame.x ? left : right]
    : [below, above, right, left]
  // Prioritise the nearest non-overlapping placement. In a packed view take the
  // least obstructed one, keeping the entire text inside the viewport.
  let best, minArea = Infinity
  for (const offset of [0, 1, -1, 2, -2, 3, -3]) {
    for (const [cx, cy, align] of choices) {
      const x = clamp(cx, 7, frame.width - w - 7)
      const top = x + w > notice.x - 6 ? notice.y + notice.h + 6 : 3
      const y = clamp(cy + offset * (h + 4), top, frame.height - (frame.inset ?? 0) - 50 - h)
      let area = 0
      for (const box of taken) {
        const dx = Math.min(x + w, box.x + box.w) - Math.max(x, box.x)
        const dy = Math.min(y + h, box.y + box.h) - Math.max(y, box.y)
        if (dx > -3 && dy > -3) area += (dx + 3) * (dy + 3)
      }
      if (area < minArea) {
        best = { x, y, w, h, align }
        if (area === 0) return best
        minArea = area
      }
    }
  }
  return best
}

// Resolve collisions on the full-size sphere. Following each moving node
// from that anchor avoids flipping the label to a different side mid-slide.
export function labels(points, frame, projected, colors) {
  const anchors = new Map(projected.map(point => [point.node, point]))
  const taken = points.map(p => {
    const margin = p.r + (isCore(p.node) || p.node.status === 'blocked' ? 8 : 2)
    return { x: p.x - margin, y: p.y - margin, w: 2 * margin, h: 2 * margin }
  })
  const priority = p => (p.node.status === 'blocked' ? 4 : 0) + (isCore(p.node) ? 2 : 0) + p.z
  const narrow = frame.width < 850
  // The notice stays anchored to the whole window when details narrow the map.
  const notice = noticeFrame(frame.windowWidth ?? frame.width)
  return [...points].sort((a, b) => priority(b) - priority(a)).map(point => {
    const { node } = point
    const root = isCore(node), urgent = node.status === 'blocked'
    const duplicate = points.some(p => p.node !== node && p.node.name === node.name)
    const titleSize = clamp(frame.width * 0.0142, 14, 19) + (root ? 2 : 0)
    const subSize = Math.round(clamp(titleSize * 0.78, 12, 15))
    const state = statusText(node)
    const info = root && !narrow ? [node.app, state] : [state]
    if (node.task && node.role) info.unshift(duplicate ? numberedRole(node) : node.role)
    if (duplicate && !node.role) info.unshift(node.address ?? '#' + node.number)
    const detail = info.join(' · ')
    const limit = Math.min(260, frame.width * (narrow ? 0.24 : 0.2))
    const w = Math.min(limit, Math.max(measure(node.name, titleSize), measure(detail, subSize)))
    const h = Math.ceil(titleSize * 1.33 + subSize * 1.35 + 3)
    const slot = place(point, w, h, frame, taken, notice)
    taken.push(slot)
    const anchor = anchors.get(node)
    const box = { ...slot, x: slot.x + (anchor.x - point.x), y: slot.y + (anchor.y - point.y) }
    anchor.label = box
    const relation = node.relation === 'ownership' ? '歸屬線' : node.parent ? '委派線' : null
    const description = [node.name, root ? '主代理' : '子代理', node.app, node.role, node.address, relation, state]
      .filter(Boolean).join('，')
    const color = root || urgent ? colors.accent : node.status === 'done' ? '#B0E7EE' : '#ADD3B8'
    const label = div().id('label-' + nodeKey(node)).absolute().left(box.x).top(box.y).w(w).h(h)
      .text_color(colors.foreground)
      .opacity(point.opacity * (!urgent && (point.z < -0.15 || node.status === 'idle') ? 0.86 : 1))
      .child(image('mods/agent-map/shade.svg').absolute().left(-16).top(-8).w(w + 32).h(h + 16))
    if (point.interactive) label.tooltip(description).accessibility_label(description)
    if (box.align === 'center') label.text_center()
    if (box.align === 'right') label.text_right()
    return label.child(div().text_size(titleSize).line_height(1.33).font_bold().truncate().child(node.name))
      .child(div().mt(3).text_size(subSize).line_height(1.35).text_color(color).font_semibold().truncate().child(detail))
  })
}
