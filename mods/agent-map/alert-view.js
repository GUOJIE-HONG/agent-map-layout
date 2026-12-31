import { div, image } from 'gpui-kit'
import { Popup } from 'gpui-base'
import { checking, run, theme } from 'herdr'
import { Alerts, noticeFrame } from './alerts.js'
import { openSession, route } from './navigation.js'
import { t } from './text.js'

// The two bars share one queue. Only the visible bar mounts a Popup, which
// can paint beyond its bounds without opening a keyboard-owning dialog.
export class AlertBar {
  constructor(route, cx) {
    this.alerts = route.alerts ??= new Alerts()
    this.open = cx.focus_handle()
    this.dismiss = cx.focus_handle()
  }

  stop() {
    this.timer?.cancel()
    this.timer = null
    if (this.notice) this.alerts.hold(this.notice, { hover: false, focus: false }, Date.now())
    this.notice = null
  }

  focused() {
    return this.open.is_focused() || this.dismiss.is_focused()
  }

  restoreFocus(cx) {
    // Dismissing a focused control leaves Herdr's dialog frame holding
    // the keyboard. Reattach its exact terminal, never the model pane.
    if (route?.session) openSession(route.session, cx)
    else run('agent-map.resume')
  }

  render(root, { map, tracking }, width, cx) {
    const notice = this.alerts.update(map, Date.now(), tracking.loaded, route?.session?.address)
    if (this.notice && this.notice !== notice) {
      if (!notice && this.focused()) this.restoreFocus(cx)
      this.stop()
    }
    if (!notice) return root
    this.notice = notice
    if (!checking()) this.timer ??= cx.timer.every(100, cx => {
      const focus = this.focused()
      const now = Date.now()
      this.alerts.hold(notice, { focus }, now)
      if (this.alerts.tick(now) !== notice) cx.notify()
    })
    const activate = (action, cx) => {
      if (this.alerts.current !== notice) return
      const target = this.alerts.act(notice, action, Date.now())
      this.stop()
      const restore = this.focused() ? cx => this.restoreFocus(cx) : undefined
      if (target) openSession(target, cx, restore)
      else restore?.(cx)
      cx.notify()
    }
    const colors = theme()
    const control = (action, label) => div().id('notice-' + notice.id + '-' + action)
      .accessibility_label(label).cursor_pointer().track_focus(this[action]).tab_stop(true)
      .hover(s => s.bg(colors.hover)).focus(s => s.bg(colors.hover))
      .on_mouse_down('left', (_, cx) => cx.stop_propagation())
      .on_click((_, cx) => activate(action, cx))
      .on_key_down(({ key }, cx) => {
        if (key !== 'enter' && key !== 'space' && key !== 'escape') return
        cx.stop_propagation()
        activate(key === 'escape' ? 'dismiss' : action, cx)
      })
    const { name, kind } = notice
    const status = t('status.' + kind)
    const title = notice.space + ' · ' + status
    const action = t(notice.action)
    const { compact, right, y, w, h } = noticeFrame(width)
    const card = div().id('notice').flex().items_center().w(w).h(h)
      .bg(colors.popover).text_color(colors.foreground).border(1).border_color(colors.input)
      .rounded(compact ? 9 : 13).overflow_hidden()
      .on_hover((hover, cx) => this.alerts.hold(notice, { hover }, Date.now()))
      .child(control('open', title + ' · ' + name + ' · ' + action)
        .flex_1().min_w(0).h_full().flex().items_center().gap(compact ? 6 : 9).px(compact ? 8 : 12)
        .when(!compact, el => el.child(image('mods/agent-map/' + kind + '.svg').size(33).flex_none()))
        .child(div().flex_1().min_w(0).flex().flex_col().gap(2)
          .child(div().flex().items_center().text_size(compact ? 12 : 13).text_color(colors.muted)
            .child(div().min_w(0).truncate().tooltip(notice.space).child(notice.space))
            .child(div().flex_none().child(' · ' + status)))
          .child(div().truncate().tooltip(name).text_size(compact ? 14 : 16).font_bold().child(name)))
        .child(div().flex_none().text_size(compact ? 12 : 13).text_color(colors.accent).child(action + ' ↗')))
      .child(control('dismiss', t('closeNotice')).flex_none().size(32).mr(6).rounded(16)
        .flex().items_center().justify_center().text_size(19).text_color(colors.muted).child('×'))
    return root.child(div().absolute().right(right).bottom(0).size(1)
      .child(Popup.new('agent-alert', div().size(1)).anchor('top_right')
        .content(div().pt(y).child(card))))
  }
}
