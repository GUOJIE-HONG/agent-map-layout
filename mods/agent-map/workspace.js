import { div } from 'gpui-kit'
import { closeOverlay, exec, knownAgents, pickFolder, run, spaces, theme } from 'herdr'
import { openSession, route, snapshot } from './navigation.js'
import { toolKey, tools } from './tools.js'
import { t } from './text.js'

function button(id, label, click) {
  const colors = theme()
  return div().id(id).flex_none().h(36).px(12).rounded(7).flex().items_center()
    .bg(colors.surface).hover(s => s.bg(colors.hover)).cursor_pointer()
    .accessibility_label(label).on_click((_, cx) => click(cx))
    .child(div().min_w(0).truncate().child(label))
}

export class WorkspaceDialog {
  constructor({ mode, space, overlay }) {
    this.mode = mode
    this.space = space
    this.overlay = overlay
  }

  choose(cx) {
    cx.spawn(async cx => {
      try {
        this.folder = await pickFolder({ prompt: t('chooseFolder') }) || this.folder
      } catch {
        this.error = ['folderFailed']
      }
      cx.notify()
    })
  }

  launch(tool, cx) {
    if (this.busy) return
    this.busy = true
    this.error = null
    cx.notify()
    cx.spawn(async cx => {
      try {
        const existing = this.mode !== 'new'
        const area = existing && spaces().find(s => s.id === this.space && s.active)
        if (existing && !area) return this.fail(cx, 'spaceChanged')
        const args = existing ? { space: area.id, focus: false } : { folder: this.folder, machine: '', focus: false }
        if (tool !== 'terminal') {
          const programs = await knownAgents({ on: area?.machine ?? null })
          const program = programs.find(p => p.key === tool && p.installed)
          if (!program) return this.fail(cx, 'toolMissing', tools[tool])
          args.argv = program.run
        }
        if (this.closed || !route || route.session) return
        if (existing && !spaces().some(s => s.id === area.id && s.active)) {
          return this.fail(cx, 'spaceChanged')
        }
        // The in-process run() returns null. Only the App command returns the
        // created IDs, even when another launch finishes at the same time.
        const result = await exec('herdr-app', ['do', existing ? 'tab.new' : 'space.new', JSON.stringify(args)])
        if (result.code !== 0) return this.fail(cx, 'launchFailed')
        const created = JSON.parse(result.stdout)
        if (![created.space, created.tab, created.terminal].every(id => typeof id === 'string' && id) ||
          (existing && created.space !== area.id)) {
          return this.fail(cx, 'launchUnknown')
        }
        this.pending = { tool, created }
        this.enter(cx)
        if (this.pending) {
          this.timeout = cx.timer.after(10000, cx => {
            if (!this.pending || this.closed) return
            this.pending = null
            this.fail(cx, 'launchTimeout')
          })
          cx.notify()
        }
      } catch {
        this.fail(cx, 'launchError')
      }
    })
  }

  // The dialog asks in place of Herdr's own prompt. The ID was fixed when it
  // opened, so switching workspaces meanwhile cannot close another one.
  closeSpace(cx) {
    if (!spaces().some(s => s.id === this.space)) return cx.notify()
    try {
      run('space.close', { id: this.space, confirmed: true })
    } catch {
      return this.fail(cx, 'closeFailed')
    }
    closeOverlay(this.overlay)
  }

  renderClose(root, colors) {
    const space = snapshot().map.find(s => s.id === this.space)
    if (!space) return root.child(t('spaceGone'))
    const working = space.nodes.filter(n => n.status === 'working').length
    return root.child(div().truncate().tooltip(space.name).child(space.name))
      .child(div().text_color(colors.muted)
        .child(t('closeWarning', space.nodes.length, working, space.shells.length)))
      .child(button('close-space', t('closeSpace'), cx => this.closeSpace(cx)).text_color(colors.blocked))
  }

  fail(cx, ...message) {
    this.busy = false
    this.error = message
    cx.notify()
  }

  enter(cx) {
    if (!this.pending || this.closed || !route || route.session) return
    const { tool, created } = this.pending
    const live = snapshot()
    const space = live.map.find(s => s.id === created.space)
    const source = tool === 'terminal' ? space?.shells : space?.nodes
    const target = source?.find(t => t.tab === created.tab && t.address === created.terminal)
    if (target && (tool === 'terminal' || toolKey(target.program) === tool)) {
      this.pending = null
      this.timeout?.cancel()
      closeOverlay(this.overlay)
      // Closing this dialog cancels its tasks, including the tracking check
      // for a known CLI session. Herdr just returned this exact terminal, so
      // open it by address without that check.
      openSession({ ...target, session: undefined }, cx)
    }
  }

  render(cx) {
    // Herdr re-renders the dialog when it publishes the new terminal.
    if (this.pending) this.enter(cx)
    const colors = theme()
    const root = div().flex().flex_col().gap(9).p(18).bg(colors.popover).text_color(colors.foreground)
    const titles = { new: 'newSpace', agent: 'newAgent', terminals: 'terminals', close: 'closeSpace' }
    root.child(div().font_bold().text_size(18).child(t(titles[this.mode])))
    if (this.mode === 'close') this.renderClose(root, colors)
    if (this.mode === 'new' && !this.busy) root.child(button('folder', t('chooseFolder'), cx => this.choose(cx)))
    if (this.folder) root.child(div().truncate().text_ellipsis_middle().tooltip(this.folder).text_color(colors.muted).child(this.folder))
    if (this.busy) return root.child(t('starting'))
    if (this.mode === 'terminals') {
      const space = snapshot().map.find(s => s.id === this.space && s.active)
      root.child(button('add-terminal', t('newTerminal'), cx => this.launch('terminal', cx)))
      const list = div().id('terminals').flex().flex_col().gap(6)
      if (space?.shells.length > 4) list.h(162).overflow_y_scrollbar().mode('always')
      for (const shell of space?.shells ?? []) {
        list.child(button('terminal-' + shell.address, shell.name + ' · ' + shell.address, () => {
          closeOverlay(this.overlay)
          openSession(shell)
        }))
      }
      root.child(list)
    }
    if (this.folder || this.mode === 'agent') {
      for (const [key, label] of Object.entries(tools)) {
        if (key === 'terminal' && this.mode === 'agent') continue
        root.child(button(key, label, cx => this.launch(key, cx)))
      }
    }
    if (this.error) root.child(div().text_color(colors.blocked).child(t(...this.error)))
    return root.child(button('cancel', t('cancel'), () => closeOverlay(this.overlay)))
  }
}
