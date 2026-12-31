import { div, image } from 'gpui-kit'
import { closeOverlay, run, theme } from 'herdr'
import { t } from './text.js'

// Herdr 0.1.21 provides no event type. Match all three fields on its two
// generated agent toasts. Never use a toast title to identify a session.
export function agentToast({ title, level, action }) {
  return action?.name === 'agent.focus' && typeof action.args?.terminal === 'string' &&
    ((level === 'error' && title.endsWith(' needs you')) ||
      (level === 'info' && title.endsWith(' finished')))
}

// A layout can choose only one toast mod. Keep the original actions, severity,
// details and machine-login copy operation for other notifications.
export function toast(p, view) {
  const colors = theme()
  const dot = { error: colors.blocked, warning: colors.working, success: colors.done }
  const machine = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/.exec(p.body ?? '')?.[1]
  const content = div().flex_1().min_w(0).flex().flex_col().gap(3)
    .child(div().text_size(13).font_semibold().truncate().tooltip(p.title).child(p.title))
  if (p.body) content.child(div().text_size(12).text_color(colors.muted).truncate()
    .tooltip(p.body).child(machine ? 'hc machine login ' + machine : p.body.split('\n')[0]))
  const row = div().id('toast').size_full().flex().items_center().gap(12).px(16)
    .text_color(colors.foreground).bg(colors.popover).hover(s => s.bg(colors.hover)).cursor_pointer()
    .on_click(() => {
      if (p.action?.name) run(p.action.name, p.action.args ?? {})
      closeOverlay(p.overlay)
    })
    .child(p.icon ? image(p.icon).size(18).flex_none() :
      div().size(8).rounded(4).flex_none().bg(dot[p.level] ?? colors.accent))
    .child(content)
  if (machine) row.child(div().id('copy-login').flex_none().px(6).py(3).rounded(4).bg(colors.raised)
    .text_size(12).on_click((_, cx) => {
      cx.stop_propagation()
      cx.write_to_clipboard('hc machine login ' + machine)
      view.copied = true
      cx.notify()
    }).child(t(view.copied ? 'copied' : 'copy')))
  return row
}
