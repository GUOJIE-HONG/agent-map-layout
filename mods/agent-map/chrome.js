import { div, image } from 'gpui-kit'
import { run, window } from 'herdr'

const muted = '#A2C7AF'

function windowControls() {
  return div().absolute().right(6).h_full().flex().items_center()
    .children([['minimize', '−', '最小化'], ['maximize', '□', '最大化'], ['close', '×', '關閉']]
      .map(([action, symbol, hint]) => div().id('window-' + action).tooltip(hint).w(32).h(30)
        .text_center().text_size(19).rounded(6).hover(s => s.bg('#163524'))
        .on_mouse_down('left', (_, cx) => cx.stop_propagation())
        .on_click(() => run('window.' + action)).child(symbol)))
}

export function bar(root, map, current, width) {
  const os = window()
  const left = os?.platform === 'macos' && !os?.fullscreen ? 86 : 26
  const small = width < 950
  root.bg('#020C07').border_b(1).border_color('#1C3528')
    .flex().items_center().pl(left).gap(small ? 8 : 14)
  if (width >= 760) root.child(image('mods/agent-map/mark.svg').w(30).h(30))
  root.child(div().font_bold().text_size(small ? 16 : 21).child('Agent Map'))
    .child(div().border_l(1).border_color('#315341').pl(small ? 9 : 19)
      .text_size(small ? 12 : 14).text_color(muted).child((current?.nodes.length ?? 0) + ' 個 agent'))

  const index = map.indexOf(current)
  const trackWidth = Math.min(340, width * 0.31)
  const track = div().absolute().left((width - trackWidth) / 2).w(trackWidth)
    .flex().items_center().justify_center().gap(small ? 7 : 14)
  track.child(div().font_bold().text_size(small ? 17 : 23).truncate().child(current?.name ?? '沒有工作區'))
  if (current) track.child(div().flex_none().text_size(14).text_color(muted).child((index + 1) + ' / ' + map.length))
  root.child(track)
  if (os?.buttons) root.child(windowControls())
  return root
}

export function position(root, map, current, { width, height, radius, y }) {
  const index = map.indexOf(current)
  for (const direction of [-1, 1]) {
    const neighbor = map[index + direction]
    if (!neighbor) continue
    const inset = width * 0.026
    const title = div().absolute().top(Math.min(height - 84, y + radius * 0.7)).max_w(width * 0.18)
      .text_color(muted).font_semibold().text_size(width < 760 ? 13 : 15).truncate().child(neighbor.name)
    root.child(direction < 0 ? title.left(inset) : title.right(inset))
  }
  return root.child(div().absolute().bottom(28).w_full().flex().items_center().justify_center().gap(8)
    .children(map.map(space => div().w(space === current ? 20 : 5).h(5).rounded(4)
      .bg(space === current ? '#62FF99' : '#467450'))))
}
