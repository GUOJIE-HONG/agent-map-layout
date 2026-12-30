import { div, image, PathBuilder } from 'gpui-kit'
import { arrange, project } from './projection.js'
import { labels } from './labels.js'
import { position } from './chrome.js'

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
  const body = asset((dim ? 'idle' : node.status) + '.svg', x, y, root ? 2 * r : 4.16 * r)
  const layers = []
  if (root) layers.push(asset('core.svg', x, y, r * 4.16).opacity(node.status === 'idle' ? 0.68 : 1))
  layers.push(body.opacity(dim ? 0.8 : 1))
  return layers
}

function globe(space, frame, slots, mini) {
  const { width, x, y, radius } = frame
  const coords = arrange(space.nodes, slots.get(space.id))
  slots.set(space.id, coords)
  const points = project(space.nodes, coords, frame)
  const byAddress = new Map(points.map(p => [p.node.address, p]))
  const content = div().absolute().inset_0().opacity(mini ? 0.49 : 1)
    .child(asset('sphere.png', x, y, radius * 800 / 330))
  for (const point of points) {
    if (point.node.parent) content.children(link(point, byAddress.get(point.node.parent)))
  }
  for (const point of points) content.children(bead(point))
  if (!mini) content.children(labels(points, frame))
  if (!mini && !points.length) {
    content.child(div().absolute().left(0).top(y - 25).w(width).text_center().text_size(18).font_bold()
      .child('這個工作區沒有可用的 agent'))
      .child(div().absolute().left(0).top(y + 8).w(width).text_center().text_size(14).text_color('#A2C7AF')
        .child('切換工作區，或從 layout 選單回到原本的配置'))
  }
  return content
}

export function scene(root, map, current, frame, slots) {
  const { width, height, radius } = frame
  const scale = Math.max(width / 1440, height / 900)
  root.child(asset('rain.png', width / 2, height / 2, scale * 1440, scale * 900))
  if (!current) {
    return root.flex().items_center().justify_center()
      .child('目前沒有工作區，請從 layout 選單返回原本的配置並新增工作區')
  }
  const index = map.indexOf(current)
  for (const direction of [-1, 1]) {
    const next = map[index + direction]
    if (!next) continue
    const x = (direction < 0 ? 0 : width) + direction * radius * 0.1
    root.child(globe(next, { ...frame, x, radius: radius * 0.59 }, slots, true))
  }
  root.child(globe(current, frame, slots, false))
  return position(root, map, current, frame)
}
