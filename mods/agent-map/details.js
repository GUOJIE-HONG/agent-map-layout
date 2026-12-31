import { div } from 'gpui-kit'
import { theme } from 'herdr'
import { noticeFrame } from './alerts.js'
import { openSession } from './navigation.js'
import { t } from './text.js'

export function detailsPanel(details, panel, width, height, close) {
  const colors = theme()
  const small = panel < 260 || height < 500
  const margin = small ? 8 : 16
  const notice = noticeFrame(width)
  const top = notice.y + notice.h + margin
  const fields = [
    ['tool', details.tool], ['role', details.role], ['mainAgent', details.ownerAddress],
    ['status', details.status && t('status.' + details.status)],
    ['duration', Number.isFinite(details.elapsed) && t('elapsed', details.elapsed)],
    ['lastActivity', details.lastActivity && t('activity.' + details.lastActivity)],
  ]
  const name = details.number ? t('subagent') + ' #' + details.number : details.name
  const [narrow, regular] = t('detailColumn')
  const title = div().flex_none().flex().items_center().gap(6)
    .child(div().flex_1().min_w(0).font_bold().text_size(small ? 15 : 19).truncate()
      .tooltip(name).child(name))
    .child(div().id('close-details').cursor_pointer().flex_none().size(26).rounded(6)
      .text_size(19).text_center().hover(s => s.bg(colors.hover))
      .accessibility_label(t('closeDetails')).on_click((_, cx) => close(cx)).child('×'))
  const rows = div().id('detail-fields').min_h(0).flex().flex_col().gap(small ? 4 : 12)
    .text_size(small ? 12 : 14).line_height(small ? 1.25 : 1.5).overflow_y_scrollbar()
  for (const [label, value] of fields) {
    if (!value) continue
    rows.child(div().flex_none().flex().items_center().gap(6)
      .child(div().w(small ? narrow : regular).flex_none().text_color(colors.muted).child(t(label)))
      .child(div().min_w(0).font_semibold().truncate().tooltip(value)
        .text_color(label === 'status' && !details.ended ? colors.accent : colors.foreground).child(value)))
  }
  const card = div().absolute().top(top).right(margin).w(panel - margin).max_h(Math.max(0, height - top - margin))
    .p(small ? 8 : 18).flex().flex_col().gap(small ? 6 : 16).bg(colors.popover)
    .border(1).border_color(colors.input).rounded(12).child(title).child(rows)
  if (details.owner) {
    card.child(div().id('go-to-owner').h(small ? 30 : 36).flex_none().rounded(7).bg(colors.surface)
      .border(1).border_color(colors.input).flex().items_center().justify_center()
      .text_size(small ? 13 : 15).text_color(colors.accent).cursor_pointer().hover(s => s.bg(colors.hover))
      .accessibility_label(t('goToMain')).on_click((_, cx) => openSession(details.owner, cx)).child(t('goToMain') + ' ↗'))
  }
  return card
}
