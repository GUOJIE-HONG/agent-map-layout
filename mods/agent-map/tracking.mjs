import { toolKey } from './tools.js'
import { lstatSync, mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { recordHook } from './tracking.js'
import { basename, dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const [action, tool] = process.argv.slice(2)
const script = fileURLToPath(import.meta.url)
const folder = resolve(dirname(script), '../../agent-map-tracking')
const path = join(folder, tool + '.json')
const events = ['SessionStart', 'SessionEnd', 'SubagentStart', 'SubagentStop',
  'PreToolUse', 'PostToolUse', 'PermissionRequest', 'UserPromptSubmit']
if (tool === 'claude') events.push('Notification')
const quote = s => "'" + s.replaceAll("'", "'\\''") + "'"
const suffix = ' ' + quote(script) + ' hook ' + tool
const command = 'exec ' + quote(process.execPath) + suffix
const config = tool === 'codex'
  ? resolve(process.env.CODEX_HOME || join(homedir(), '.codex'), 'hooks.json')
  : resolve(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'settings.json')

function save(path, value, mode = 0o600) {
  const tmp = path + '.' + process.pid
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode, flag: 'wx' })
  renameSync(tmp, path)
}

function configure(enable) {
  const meta = lstatSync(config, { throwIfNoEntry: false })
  if (!meta && !enable) return rmSync(path, { force: true })
  if (meta && !meta.isFile()) throw new Error()
  const value = meta ? JSON.parse(readFileSync(config, 'utf8')) : {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
  if (value.hooks === undefined) value.hooks = {}
  if (!value.hooks || typeof value.hooks !== 'object' || Array.isArray(value.hooks)) throw new Error()
  const valid = h => typeof h?.type === 'string' && h.type.trim() &&
    (h.type !== 'command' || (typeof h.command === 'string' && h.command.trim()))
  for (const groups of Object.values(value.hooks)) {
    if (!Array.isArray(groups) || !groups.every(g => Array.isArray(g?.hooks) &&
      (g.matcher === undefined || typeof g.matcher === 'string') && g.hooks.every(valid))) throw new Error()
  }
  let changed = enable
  for (const name of events) {
    const groups = value.hooks[name] ?? []
    const kept = []
    for (const group of groups) {
      const hooks = group.hooks.filter(h => !(h.type === 'command' && h.command === command))
      if (hooks.length !== group.hooks.length) changed = true
      if (hooks.length || !group.hooks.length) kept.push({ ...group, hooks })
    }
    if (enable) kept.push({ hooks: [{ type: 'command', command, timeout: 3 }] })
    if (kept.length) value.hooks[name] = kept
    else delete value.hooks[name]
  }
  mkdirSync(dirname(config), { recursive: true, mode: 0o700 })
  if (changed) save(config, value, meta?.mode)
  if (enable) {
    if (!lstatSync(path, { throwIfNoEntry: false })) save(path, { sessions: [] })
  } else rmSync(path, { force: true })
}

// Serialize simultaneous subagent reports before atomically replacing the snapshot.
function locked(fn) {
  const lock = path + '.lock'
  const start = Date.now()
  for (;;) {
    try {
      mkdirSync(lock, { mode: 0o700 })
      break
    } catch (err) {
      if (err.code !== 'EEXIST' || Date.now() - start > 1200) throw err
      const held = lstatSync(lock, { throwIfNoEntry: false })
      if (held && !held.isDirectory()) throw err
      if (held && Date.now() - held.mtimeMs > 10000) rmdirSync(lock)
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10)
    }
  }
  try { return fn() } finally { rmdirSync(lock) }
}

function receive() {
  const { HC_TERMINAL_ID: address, HC_TERMINAL_SOCKET: socket, SSH_CONNECTION } = process.env
  if (!/^t[a-z0-9]+$/.test(address) || !socket || SSH_CONNECTION || !lstatSync(path, { throwIfNoEntry: false })) return
  const at = Date.now()
  let terminal, hook
  try {
    // hc may still report the shell during SessionStart. The CLI process
    // group is also the foreground PID Herdr exposes after the next update.
    const opts = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 800 }
    const processInfo = execFileSync('/bin/ps', ['-p', String(process.ppid), '-o', 'pgid=,comm='], opts)
    const [, pid, name] = processInfo.trim().match(/^(\d+)\s+(.+)$/)
    if (basename(name) !== tool) return
    const lookup = id => {
      const entry = JSON.parse(execFileSync('hc', ['get', '--json', id], {
        ...opts, env: { ...process.env, HC_SOCKET: socket },
      }))
      if (entry.address === id && entry.state === 'live') return entry
    }
    for (;;) {
      terminal = lookup(address)
      if (!terminal) return
      // hc get exposes foreground.name; the App SDK exposes program.key.
      const key = terminal.program?.key ?? terminal.foreground?.name
      const group = terminal.foreground?.pid ?? terminal.pid
      if (group === Number(pid) && !terminal.program?.shell && (!key || toolKey(key) === tool)) {
        terminal.program ??= { key: tool }
        break
      }
      if (toolKey(key) || Date.now() - at >= 650) return
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60)
    }
    const seen = new Set([address])
    let source = terminal
    while (!source.labels?.['herdr.space']) {
      if (!/^t[a-z0-9]+$/.test(source.parent) || seen.has(source.parent) || Date.now() - at > 800) return
      seen.add(source.parent)
      source = lookup(source.parent)
      if (!source) return
    }
    hook = JSON.parse(readFileSync(0, 'utf8'))
    if (!events.includes(hook.hook_event_name)) return
  } catch {
    hook = null
  }
  locked(() => {
    if (!lstatSync(path, { throwIfNoEntry: false })) return
    const feed = JSON.parse(readFileSync(path, 'utf8'))
    feed.error = !hook
    if (hook) recordHook({ [tool]: feed }, tool, terminal, hook, at)
    save(path, feed)
  })
}

try {
  if (!['codex', 'claude'].includes(tool)) throw new Error()
  if (action === 'enable' || action === 'disable') {
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    locked(() => configure(action === 'enable'))
  } else if (action === 'hook') receive()
  else throw new Error()
} catch {
  if (action === 'hook') process.exit(0)
  console.error('追蹤設定無法更新。請檢查設定檔、權限與參數 (enable|disable codex|claude)。')
  process.exitCode = 1
}
