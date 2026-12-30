import { expiredUsage, usageBatch } from './usage.js'

export class UsageFeed {
  constructor(host, now = Date.now) {
    this.host = host
    this.now = now
    this.rows = []
    this.tried = 0
  }

  watch(cx, overlay) {
    if (this.host.checking()) return
    // Only the permanent header polls. A session gets its own GPUI task so
    // its repaint uses that view's context, even when a request spans sessions.
    if (overlay) {
      const session = this.session = {}
      cx.spawn(async cx => {
        while (this.session === session) {
          await new Promise(resolve => { session.wake = resolve })
          if (this.session === session) cx.notify()
        }
      })
      return () => {
        if (this.session === session) this.session = null
        session.wake?.()
      }
    }

    let closed = false
    const tick = cx => {
      if (closed) return
      if (this.host.window()?.visible) poll(cx)
      else cx.timer.after(60000, tick)
    }
    const poll = (cx, initial = false) => cx.spawn(async cx => {
      const delay = await this.refresh(() => {
        if (closed) return
        cx.notify()
        this.session?.wake?.()
      })
      if (closed) return
      // The layout or cache may not be ready during init. Allow one more
      // initial read even if the window was minimized before the first tick.
      if (initial && !this.rows.length) {
        cx.timer.after(1000, cx => { if (!closed) poll(cx) })
      } else cx.timer.after(Math.min(delay ?? 60000, 60000), tick)
    })
    poll(cx, true)
    return () => {
      closed = true
      this.pending = null
      this.rows = []
      this.failedAt = undefined
      this.session?.wake?.()
      this.session = null
    }
  }

  active() {
    return !this.host.checking() && this.host.shared('layout') === 'agent-map'
  }

  async refresh(notify = () => {}) {
    if (this.pending || !this.active()) return
    const request = { notify }
    this.pending = request
    try {
      return await this.load(request)
    } finally {
      if (this.pending === request) this.pending = null
    }
  }

  async load(request) {
    const { home, appHome, readTextFile, exec, window } = this.host
    const os = window()?.platform
    if (!os) return
    const folder = os === 'macos' ? 'Library/Caches/' : os === 'windows' ? 'AppData/Local/' : ''
    const path = home() + '/' + folder + 'herdr-sessions/usage.json'
    const batch = usageBatch(await readTextFile(path).catch(() => null), this.now(), this.rows)
    if (this.pending !== request) return
    this.rows = !batch || batch.at <= this.failedAt ? expiredUsage(batch?.rows ?? this.rows) : batch.rows
    request.notify()
    const last = Math.max(batch?.at ?? 0, this.tried)
    if (os !== 'macos' || !window()?.visible) return
    const delay = last + 5 * 60000 - this.now()
    if (delay > 0) return delay
    const helper = appHome() + '/mods/dbz-status/usage.py'
    if (!await readTextFile(helper).catch(() => null)) return
    if (this.pending !== request || !this.active() || !window()?.visible) return
    this.tried = this.now()
    const result = await exec('/usr/bin/python3', ['-X', 'utf8', helper], { timeout: 120000 }).catch(() => null)
    if (this.pending !== request) return
    const fresh = result?.code === 0 && usageBatch(result.stdout, this.now(), this.rows)
    this.failedAt = fresh ? undefined : this.tried
    this.rows = fresh ? fresh.rows : expiredUsage(this.rows)
    request.notify()
  }
}
