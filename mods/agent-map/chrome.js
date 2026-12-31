import { div, image } from 'gpui-kit'
import { openOverlay, run, theme, window } from 'herdr'
import { usageBar } from './usage-bar.js'
import { t } from './text.js'

function workspaceButton(label, hint, mode, space, colors) {
  return div().id('workspace-' + mode).tooltip(hint).accessibility_label(hint).cursor_pointer()
    .flex_none().flex().items_center().justify_center().h(32).rounded(7)
    .text_color(colors.accent).hover(s => s.bg(colors.hover))
    .on_mouse_down('left', (_, cx) => cx.stop_propagation())
    .on_click(() => openOverlay({
      kind: 'dialog', mod: 'agent-map', width: 380,
      props: { part: 'workspace', mode, space },
    })).child(label)
}

function windowControls(colors) {
  return div().absolute().right(6).h_full().flex().items_center()
    .children([['minimize', '−', t('minimize')], ['maximize', '□', t('maximize')], ['close', '×', t('close')]]
      .map(([action, symbol, hint]) => div().id('window-' + action).tooltip(hint).w(32).h(30)
        .text_center().text_size(19).rounded(6).hover(s => s.bg(colors.hover))
        .on_mouse_down('left', (_, cx) => cx.stop_propagation())
        .on_click(() => run('window.' + action)).child(symbol)))
}

function arrow(direction, target, small, colors) {
  const previous = direction < 0
  const hint = t(previous ? 'previousSpace' : 'nextSpace')
  const button = div().id(previous ? 'previous' : 'next').size(small ? 30 : 38).flex_none()
    .flex().items_center().justify_center().text_size(small ? 23 : 27).rounded(8)
    .accessibility_label(hint).on_mouse_down('left', (_, cx) => cx.stop_propagation())
    .child(previous ? '‹' : '›')
  if (!target) return button.opacity(0.27)
  return button.tooltip(hint + ' · ' + target.name).cursor_pointer().hover(s => s.bg(colors.hover))
    .on_click(() => run(previous ? 'agent-map.previous' : 'agent-map.next'))
}

function sessionBar(root, { space, session }, width, small, colors) {
  const duplicate = session.kind === 'terminal' || space.nodes.some(n => n.name === session.name && n.address !== session.address)
  const tool = duplicate ? session.app + ' · ' + session.address : session.app
  const back = div().id('back').flex_none().flex().items_center().gap(8)
    .px(9).h(38).rounded(7).cursor_pointer().hover(s => s.bg(colors.hover))
    .on_mouse_down('left', (_, cx) => cx.stop_propagation())
    .on_click(() => run('agent-map.back')).accessibility_label(t('back'))
    .child(div().text_size(21).child('←')).child(t('back'))
  root.text_size(small ? 13 : 16).child(back)
    .child(div().flex_none().border_l(1).border_color(colors.border).pl(small ? 9 : 20)
      .text_color(colors.muted).max_w(width * 0.17).truncate().child(space.name))
    .child(div().text_color(colors.muted).child('›'))
    .child(div().font_bold().min_w(0).max_w(width * 0.25).truncate()
      .tooltip(session.name + ' · ' + session.address).child(session.name))
    .child(div().text_color(colors.muted).truncate().child(tool))
}

function trackingDot({ status, tools }) {
  const colors = { ok: '#62FF99', partial: '#FFBD58', error: '#FF7777', unknown: '#87998F' }
  const text = 'Codex · ' + t('tracking.' + tools.codex) + '\nClaude Code · ' + t('tracking.' + tools.claude)
  return div().id('tracking').size(18).flex_none().flex().items_center().justify_center()
    .tooltip(text).accessibility_label(text)
    .child(div().size(8).rounded(4).bg(colors[status]))
}

export function bar(root, map, current, width, active, usage, tracking, closing) {
  const colors = theme()
  const os = window()
  const left = os?.platform === 'macos' && !os?.fullscreen ? 86 : 26
  const small = width < 950
  const right = os?.buttons ? 112 : small ? 12 : 30
  const usageWidth = Math.min(448, Math.max(width < 540 ? 168 : 190, (width - left - right) * 0.37))
  const end = width - right - usageWidth - 10
  root.bg(colors.chrome).border_b(1).border_color(colors.border)
    .flex().items_center().pl(left).pr(width - end).gap(small ? 8 : 14)
    .child(usageBar(usageWidth, right, colors, usage))
  if (os?.buttons) root.child(windowControls(colors))
  if (active) {
    sessionBar(root, active, width, small, colors)
    return root
  }

  const compact = end - left < 286
  const stacked = width < 860 && !compact
  const title = div().flex().items_center().gap(stacked ? 3 : small ? 8 : 14)
  if (stacked) title.flex_col()
  if (compact) title.absolute().top(4).left(left)
  const agents = current?.nodes.length ?? 0
  const settings = div().id('settings').flex_none().flex().items_center().gap(14)
    .h(small ? 30 : 40).px(6).mx(-6).rounded(7).cursor_pointer().hover(s => s.bg(colors.hover))
    .tooltip(t('openSettings')).accessibility_label('Agent Map · ' + t('openSettings'))
    .on_mouse_down('left', (_, cx) => cx.stop_propagation())
    .on_click(() => run('app.settings'))
  if (!small) settings.child(image('mods/agent-map/mark.svg').w(30).h(30))
  settings.child(div().font_bold().text_size(compact ? 14 : small ? 16 : 21).child('Agent Map'))
  title.child(settings)
    .child(div().when(!stacked && !compact, el => el.border_l(1).border_color(colors.border).pl(small ? 9 : 19))
      .flex().items_center().gap(2).text_size(small ? 12 : 14).text_color(colors.muted)
      .child(end - left < 175 ? String(agents) : t('agentCount', agents)).child(trackingDot(tracking)))
  root.child(title)

  const start = left + (compact ? 0 : stacked ? 110 : small ? 196 : 290)
  const index = map.indexOf(current)
  const trackWidth = Math.max(0, Math.min(end - start, 400, compact ? width : width * 0.35))
  const x = Math.max(start, Math.min((width - trackWidth) / 2, end - trackWidth))
  const track = div().absolute().left(x).w(trackWidth)
    .flex().items_center().justify_center().gap(compact ? 3 : small ? 7 : 14)
  if (compact) track.top(38)
  track.child(arrow(-1, map[index - 1], small, colors))
  track.child(div().min_w(0).font_bold().text_size(compact ? 14 : small ? 17 : 23).truncate()
    .tooltip(current?.name ?? t('noSpace')).child(current?.name ?? t('noSpace')))
  if (current && trackWidth >= 280) track.child(div().flex_none().text_size(14).text_color(colors.muted).child((index + 1) + ' / ' + map.length))
  track.child(arrow(1, map[index + 1], small, colors))
  const action = current && closing === current.id
    ? workspaceButton('−', t('closeSpace') + ' · ' + current.name, 'close', current.id, colors).text_color(colors.blocked)
    : workspaceButton('＋', t('newSpace'), 'new', null, colors)
  track.child(action.w(30).text_size(21))
  return root.child(track)
}

export function position(root, map, current, { width, height, radius, y, inset = 0 }) {
  const colors = theme()
  const index = map.indexOf(current)
  for (const direction of [-1, 1]) {
    const neighbor = map[index + direction]
    if (!neighbor) continue
    const margin = width * 0.026
    const title = div().absolute().top(Math.min(height - inset - 84, y + radius * 0.7)).max_w(width * 0.18)
      .text_color(colors.muted).font_semibold().text_size(width < 760 ? 13 : 15).truncate().child(neighbor.name)
    root.child(direction < 0 ? title.left(margin) : title.right(margin))
  }
  const narrow = width < 760
  const tight = width < 360
  const guide = div().absolute().bottom(12 + inset).w_full().flex().items_center().justify_center()
    .gap(tight ? 6 : narrow ? 12 : 24).text_size(narrow ? 12 : 13).text_color(colors.muted)
  if (width > 600) guide.child(t(narrow ? 'dragShort' : 'drag'))
  guide.child(workspaceButton(t('addAgent'), t('addAgentHint'), 'agent', current.id, colors)
    .px(tight ? 5 : 12).border(1).border_color(colors.input).bg(colors.surface))
  if (!tight && width > (width > 600 ? 620 : 280) + map.length * 13) {
    guide.child(div().flex().items_center().gap(8)
      .children(map.map(space => div().w(space === current ? 20 : 5).h(5).rounded(4)
        .bg(space === current ? colors.accent : '#467450'))))
  }
  const label = t('terminalCount', current.shells.length)
  guide.child(workspaceButton(label, label, 'terminals', current.id, colors)
    .px(tight ? 5 : 12).border(1).border_color(colors.input).bg(colors.surface))
  if (width > 600) guide.child(t(narrow ? 'swipeShort' : 'swipe'))
  return root.child(guide)
}
