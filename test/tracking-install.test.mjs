import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "agent-map 'hooks "))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const home = join(root, 'app')
  const env = { HOME: root, PATH: process.env.PATH, CODEX_HOME: join(root, 'codex'), CLAUDE_CONFIG_DIR: join(root, 'claude') }
  execFileSync(process.execPath, ['install.mjs', home], { env })
  const config = { codex: join(root, 'codex/hooks.json'), claude: join(root, 'claude/settings.json') }
  const script = join(home, 'mods/agent-map/tracking.mjs')
  const run = (action, tool) => execFileSync(process.execPath, [script, action, tool], { env, stdio: 'pipe' })
  for (const tool of Object.keys(config)) mkdirSync(join(root, tool))
  return { home, config, env, run }
}

for (const tool of ['codex', 'claude']) {
  test(tool + ' 可單獨反覆啟用與移除，原有及後加的 hooks 和其他設定都保留', t => {
    const { config, run } = setup(t)
    const path = config[tool]
    const existing = { hooks: [{ type: 'command', command: 'echo original' }] }
    const original = { description: 'test', hooks: { PreToolUse: [existing], Stop: [existing] } }
    writeFileSync(path, JSON.stringify(original))
    run('enable', tool)
    run('enable', tool)
    const enabled = JSON.parse(readFileSync(path))
    assert.equal(enabled.hooks.PreToolUse.length, 2)
    assert.equal(enabled.hooks.SubagentStart.length, 1)
    assert.equal(enabled.hooks.SubagentStop.length, 1)
    assert.deepEqual(enabled.hooks.PreToolUse[0], existing)
    enabled.hooks.SubagentStop.push(existing)
    writeFileSync(path, JSON.stringify(enabled))
    run('disable', tool)
    run('disable', tool)
    original.hooks.SubagentStop = [existing]
    assert.deepEqual(JSON.parse(readFileSync(path)), original)
  })
}

test('拒絕非預期設定格式，不覆寫既有設定也不在錯誤訊息包含設定內容', t => {
  const { config, run } = setup(t)
  for (const text of ['{"PRIVATE"', '["PRIVATE"]', '{"hooks":["PRIVATE"]}', '{"hooks":{"SessionStart":"PRIVATE"}}']) {
    writeFileSync(config.claude, text)
    assert.throws(() => run('enable', 'claude'), e => !e.stderr.includes('PRIVATE'))
    assert.equal(readFileSync(config.claude, 'utf8'), text)
  }
})

test('啟用後尚無資料，Herdr 以外的事件不改狀態，移除一套工具不影響另一套', t => {
  const { home, env, config, run } = setup(t)
  const files = join(home, 'agent-map-tracking')
  for (const tool of ['codex', 'claude']) {
    run('enable', tool)
    const { command } = JSON.parse(readFileSync(config[tool])).hooks.SubagentStart[0].hooks[0]
    const input = JSON.stringify({ hook_event_name: 'SubagentStart', agent_id: 'a', session_id: 's1', prompt: 'PRIVATE' })
    assert.equal(execFileSync('/bin/sh', ['-c', command], { input, env, encoding: 'utf8' }), '')
    assert.deepEqual(JSON.parse(readFileSync(join(files, tool + '.json'))), { sessions: [] })
  }
  run('disable', 'codex')
  assert.throws(() => readFileSync(join(files, 'codex.json')), { code: 'ENOENT' })
  assert.deepEqual(JSON.parse(readFileSync(join(files, 'claude.json'))), { sessions: [] })
})

test('使用者將另一支指令加進同一個群組後，移除只移除自己的指令', t => {
  const { config, run } = setup(t)
  run('enable', 'claude')
  const value = JSON.parse(readFileSync(config.claude))
  const original = { type: 'command', command: 'echo new' }
  value.hooks.SessionStart[0].hooks.push(original)
  writeFileSync(config.claude, JSON.stringify(value))
  run('disable', 'claude')
  assert.deepEqual(JSON.parse(readFileSync(config.claude)).hooks.SessionStart, [{ hooks: [original] }])
})

test('未安裝時移除不改動任何設定，追蹤鎖正被占用時保留原設定與資料', t => {
  const { home, config, run } = setup(t)
  const text = '{"model":"sample"}'
  writeFileSync(config.claude, text)
  run('disable', 'claude')
  assert.equal(readFileSync(config.claude, 'utf8'), text)
  run('enable', 'claude')
  const before = readFileSync(config.claude, 'utf8')
  const lock = join(home, 'agent-map-tracking/claude.json.lock')
  writeFileSync(lock, 'occupied')
  assert.throws(() => run('disable', 'claude'))
  assert.equal(readFileSync(config.claude, 'utf8'), before)
  assert.equal(readFileSync(lock, 'utf8'), 'occupied')
})

test('自訂 matcher 的包裝指令即使與追蹤指令同尾碼，重裝及移除均保留', t => {
  const { config, run } = setup(t)
  run('enable', 'codex')
  const command = JSON.parse(readFileSync(config.codex)).hooks.PreToolUse[0].hooks[0].command
  const audit = { matcher: 'Read', hooks: [{ type: 'command', command: command.replace(/^exec '[^']+'/, "exec '/example/audit' --trace") }] }
  const original = { hooks: { PreToolUse: [audit] } }
  writeFileSync(config.codex, JSON.stringify(original))
  run('enable', 'codex')
  run('disable', 'codex')
  assert.deepEqual(JSON.parse(readFileSync(config.codex)), original)
})

test('拒絕明確為 null 的事件、異常群組或缺少內容的指令，保留原設定', t => {
  const { config, run } = setup(t)
  for (const groups of [null, [null], [{ hooks: [null] }], [{ hooks: [{ type: 'command' }] }],
    [{ hooks: [{ type: 'command', command: 7 }] }], [{ hooks: [{ command: 'echo example' }] }]]) {
    const text = JSON.stringify({ hooks: { PreToolUse: groups } })
    writeFileSync(config.codex, text)
    assert.throws(() => run('enable', 'codex'))
    assert.equal(readFileSync(config.codex, 'utf8'), text)
  }
})

test('收集前核對本機工作區、前景工具與 PID，背景 CLI 不得覆蓋原工作', t => {
  const { home, env, run } = setup(t)
  run('enable', 'codex')
  const probe = join(home, 'probe.mjs')
  writeFileSync(probe, `import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
childProcess.execFileSync = (file, args) => {
  if (file === '/bin/ps') return process.env.GROUP + ' /example/codex'
  if (file === 'hc') return JSON.stringify(JSON.parse(process.env.TERMINALS)[args[2]])
  throw new Error('unexpected process')
}
syncBuiltinESMExports()`)
  const term = { address: 't1', created_ms: 100, state: 'live', foreground: { pid: 42 },
    labels: { 'herdr.space': 'demo' }, program: { key: 'codex' } }
  const collect = (terminal, group, agent_id) => {
    execFileSync(process.execPath, ['--import', probe, join(home, 'mods/agent-map/tracking.mjs'), 'hook', 'codex'], {
      env: { ...env, HC_TERMINAL_ID: 't1', HC_TERMINAL_SOCKET: 'fixture', GROUP: String(group),
        TERMINALS: JSON.stringify({ t1: terminal, t2: { ...term, address: 't2' } }) },
      input: JSON.stringify({ hook_event_name: 'SubagentStart', session_id: 'example', agent_id }),
    })
    return readFileSync(join(home, 'agent-map-tracking/codex.json'), 'utf8')
  }
  const initial = collect(term, 42, 'active')
  assert.match(initial, /active/)
  assert.equal(collect(term, 90, 'background'), initial)
  assert.equal(collect({ ...term, labels: {} }, 42, 'outside'), initial)
  assert.equal(collect({ ...term, program: { key: 'claude' } }, 42, 'wrong'), initial)
  assert.match(collect({ ...term, labels: {}, parent: 't2' }, 42, 'nested'), /nested/)
  assert.match(collect({ ...term, program: undefined, foreground: { pid: 42, name: 'codex' } }, 42, 'native'), /native/)
})
