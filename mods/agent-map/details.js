import { div } from 'gpui-kit'
import { theme } from 'herdr'
import { noticeFrame } from './alerts.js'
import { openSession } from './navigation.js'

function duration(ms) {
  if (!Number.isFinite(ms)) return
  const seconds = Math.floor(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  return minutes >= 60 ? Math.floor(minutes / 60) + ' 小時 ' + minutes % 60 + ' 分鐘'
    : (minutes ? minutes + ' 分鐘 ' : '') + seconds % 60 + ' 秒'
}

export function detailsPanel(details, panel, width, height, close) {
  const colors = theme()
  const small = panel < 260 || height < 500
  const margin = small ? 8 : 16
  const notice = noticeFrame(width)
  const top = notice.y + notice.h + margin
  const fields = [
    ['工具', details.tool], ['角色', details.role], ['主代理', details.ownerAddress],
    ['狀態', details.status], ['耗時', duration(details.elapsed)], ['最近活動', details.lastActivity],
  ]
  const title = div().flex_none().flex().items_center().gap(6)
    .child(div().flex_1().min_w(0).font_bold().text_size(small ? 15 : 19).truncate()
      .tooltip(details.name).child(details.name))
    .child(div().id('close-details').cursor_pointer().flex_none().size(26).rounded(6)
      .text_size(19).text_center().hover(s => s.bg(colors.hover))
      .accessibility_label('關閉詳情').on_click((_, cx) => close(cx)).child('×'))
  const rows = div().id('detail-fields').min_h(0).flex().flex_col().gap(small ? 4 : 12)
    .text_size(small ? 12 : 14).line_height(small ? 1.25 : 1.5).overflow_y_scrollbar()
  for (const [label, value] of fields) {
    if (!value) continue
    rows.child(div().flex_none().flex().items_center().gap(6)
      .child(div().w(small ? 52 : 70).flex_none().text_color(colors.muted).child(label))
      .child(div().min_w(0).font_semibold().truncate().tooltip(value)
        .text_color(label === '狀態' && !details.ended ? colors.accent : colors.foreground).child(value)))
  }
  const card = div().absolute().top(top).right(margin).w(panel - margin).max_h(Math.max(0, height - top - margin))
    .p(small ? 8 : 18).flex().flex_col().gap(small ? 6 : 16).bg(colors.popover)
    .border(1).border_color(colors.input).rounded(12).child(title).child(rows)
  if (details.owner) {
    card.child(div().id('go-to-owner').h(small ? 30 : 36).flex_none().rounded(7).bg(colors.surface)
      .border(1).border_color(colors.input).flex().items_center().justify_center()
      .text_size(small ? 13 : 15).text_color(colors.accent).cursor_pointer().hover(s => s.bg(colors.hover))
      .accessibility_label('前往主代理').on_click((_, cx) => openSession(details.owner, cx)).child('前往主代理 ↗'))
  }
  return card
}
