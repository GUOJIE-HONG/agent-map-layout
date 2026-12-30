import { div, image, PathBuilder } from 'gpui-kit'
import { theme } from 'herdr'
import { arrange, project } from './projection.js'
import { surface } from './surface.js'
import { labels } from './labels.js'
import { position } from './chrome.js'
import { sameSession } from './session.js'

const asset = (file, x, y, w, h = w) => image('mods/agent-map/' + file)
  .absolute().left(x - w / 2).top(y - h / 2).w(w).h(h)

function link(point, parent) {
  const { x, y, z, node } = point
  const urgent = node.status === 'blocked'
  const path = PathBuilder.stroke(urgent ? 1.9 : z < -0.14 ? 1 : 1.45)
    .move_to(parent.x, parent.y).line_to(x, y).build()
  const color = urgent ? '#CBFFDC' : z < -0.14 ? '#43B87999' : '#3AF888DD'
  const size = urgent ? 5 : 3
  return [
    globalThis.window.paint_path(path, color).absolute().inset_0(),
    div().absolute().size(size).rounded(size).bg(urgent ? '#FFFFFF' : '#87FFB8')
      .left(parent.x * 0.41 + x * 0.59 - size / 2).top(parent.y * 0.41 + y * 0.59 - size / 2),
  ]
}

function bead({ node, x, y, r, z }) {
  const root = !node.parent
  const dim = z < -0.17 && node.status === 'working'
  const body = asset((dim || node.status === 'unknown' ? 'idle' : node.status) + '.svg', x, y, root ? 2 * r : 4.16 * r)
  const layers = []
  if (root) layers.push(asset('core.svg', x, y, r * 4.16).opacity(node.status === 'idle' ? 0.68 : 1))
  layers.push(body.opacity(dim ? 0.8 : 1))
  return layers
}

function reveal({ x, y, node }, controls, colors) {
  const expanded = sameSession(node, controls.zoom)
  const { width, height } = controls.frame
  const motion = { duration: expanded ? 340 : 260, easing: 'ease-in-out' }
  return div().id('reveal-' + node.address).absolute().bg(colors.background)
    .left(expanded ? -4 : x).top(expanded ? -4 : y)
    .w(expanded ? width + 8 : 0).h(expanded ? height + 8 : 0)
    .rounded(7).border(1).border_color(colors.accent).opacity(expanded ? 0.94 : 0)
    .overflow_hidden().flex().items_center().justify_center()
    .child(div().font_semibold().text_size(20).truncate().child(node.name))
    .child(div().ml(12).text_size(15).text_color(colors.muted).truncate().child(node.address))
    .transition('width', motion).transition('height', motion)
    .transition('left', motion).transition('top', motion).transition('opacity', motion)
}

function globe({ space, x: centre, radius, distance }, slots, controls, press) {
  const colors = theme()
  const frame = { ...controls.frame, radius }
  const view = controls.views.get(space.id)
  const { width, x, y } = frame
  const coords = arrange(space.nodes, slots.get(space.id))
  slots.set(space.id, coords)
  const points = project(space.nodes, coords, frame, view)
  const byAddress = new Map(points.map(p => [p.node.address, p]))
  // The paths, glyphs and nodes all use the same projection on every frame.
  const content = div().id('globe-' + space.id).absolute().left(centre - x).top(0).size_full()
    .opacity(1 - 0.51 * Math.min(1, distance)).child(asset('sphere.png', x, y, radius * 800 / 330))
    .children(surface(frame, view, centre))
  for (const point of points) {
    if (point.node.parent) content.children(link(point, byAddress.get(point.node.parent)))
  }
  for (const point of points) content.children(bead(point))
  if (distance < 1) {
    const details = div().absolute().inset_0().opacity(1 - distance)
    const layout = distance ? project(space.nodes, coords, controls.frame, view) : points
    details.children(labels(layout, controls.frame, points, colors))
    const selected = points.find(p => sameSession(p.node, view.selected))
    if (selected) {
      const r = selected.r + 8
      details.child(div().absolute().left(selected.x - r).top(selected.y - r)
        .size(r * 2).rounded(r).border(2).border_color(colors.accent))
    }
    if (!points.length) {
      details.child(div().absolute().left(0).top(y - 25).w(width).text_center().text_size(18).font_bold()
        .child('這個工作區沒有可用的 agent'))
        .child(div().absolute().left(0).top(y + 8).w(width).text_center().text_size(14).text_color(colors.muted)
          .child('從下方新增 Agent，或開啟 Terminal'))
    }
    content.child(details)
  }
  if (space === controls.current) {
    content.on_mouse_down('left', (event, cx) => press(event, cx, points))
    if (!controls.reduced) content.children(points.map(point => reveal(point, controls, colors)))
  }
  return content
}

export function scene(root, controls, slots, press) {
  const { map, current, frame } = controls
  const { width, height } = frame
  const scale = Math.max(width / 1440, height / 900)
  root.child(asset('rain.png', width / 2, height / 2, scale * 1440, scale * 900))
  if (!current) {
    return root.flex().items_center().justify_center()
      .child('目前沒有工作區，點頂列的「＋」選擇專案資料夾')
  }
  for (const page of controls.globes()) root.child(globe(page, slots, controls, press))
  return position(root, map, current, frame)
}
