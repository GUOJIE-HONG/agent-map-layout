import { div } from 'gpui-kit'
import { usageDetails, usagePercent, usagePeriod } from './usage.js'
import { t } from './text.js'

const amber = '#FFBD58'

function gauge({ label, remaining, low }, width, colors) {
  const track = width >= 105 && remaining !== null
  const cell = div().flex_none().w(width).flex().items_center().justify_end().gap(track ? 7 : 3)
    .child(div().min_w(0).truncate().text_color(colors.muted).child(usagePeriod(label)))
  if (track) {
    const length = Math.min(49, width - 84)
    cell.child(div().w(length).h(5).flex_none().rounded(1).overflow_hidden().bg('#244838')
      .child(div().w(length * remaining / 100).h(5).bg(low ? amber : colors.accent)))
  }
  const amount = usagePercent(remaining)
  return cell.child(div().flex_none().text_right().font_bold().text_color(low ? amber : colors.foreground)
    .when(track, el => el.w(42)).child(amount))
}

export function usageBar(width, right, colors, rows = []) {
  const panel = div().absolute().right(right).w(width).h_full().flex().items_center().justify_end()
    .text_size(width < 300 ? 12 : 14).text_color(colors.muted)
  if (!rows.length) return panel.child(t('usage') + ' · ' + t('usage.empty'))

  const heading = width >= 420
  if (heading) panel.child(div().w(86).font_semibold().child(t('usage')))
  const area = width - (heading ? 86 : 0)
  const list = div().id('usage').w(area).flex().flex_col()
  if (rows.length > 3) list.h(66).overflow_y_scrollbar().mode('always')
  if (heading) list.pl(16).border_l(1).border_color(colors.border)
  const columns = Math.max(1, ...rows.map(row => row.windows.length))
  const stale = rows.some(row => row.status === 'expired')
  const space = area - (heading ? 17 : 0) - (rows.length > 3 ? 12 : 0)
  const compact = space < 285
  const aliases = rows.some(row => row.name.includes(' · '))
  const minimumName = (aliases ? 90 : compact ? 58 : 80) + (stale ? 44 : 0)
  const cellWidth = Math.min(133, Math.max(55, Math.floor((space - minimumName) / columns)))
  const nameWidth = Math.max(58, space - columns * cellWidth)
  rows.forEach((row, i) => {
    const details = usageDetails(row)
    const account = div().id('usage-' + i).flex_none().flex().items_center().h(rows.length > 2 ? 22 : 25)
      .tooltip(details).accessibility_label(details).w(space)
    if (nameWidth + row.windows.length * cellWidth > space) account.overflow_x_scroll()
    const title = div().flex_none().w(row.windows.length ? nameWidth : space).flex().items_center().gap(4)
      .child(div().min_w(0).font_semibold().text_color(colors.foreground).truncate().text_ellipsis_middle().child(row.name))
    if (row.status) title.child(div().flex_none().text_size(12).child(t('usage.' + row.status)))
    account.child(title)
    for (const w of row.windows) account.child(gauge(w, cellWidth, colors))
    list.child(account)
  })
  return panel.child(list)
}
