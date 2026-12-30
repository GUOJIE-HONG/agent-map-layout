import assert from 'node:assert/strict'
import test from 'node:test'
import { recordHook, trackingSnapshot } from '../mods/agent-map/tracking.js'

const terminal = (address, tool, options = {}) => ({
  address, created_ms: 100, state: 'live', foreground: { pid: 52 },
  program: { key: tool, agent: true }, labels: { 'herdr.space': 'w1' },
  cwd: '/same', ...options,
})
const codex = terminal('t1', 'codex')
const claude = terminal('t2', 'claude')
const start = { hook_event_name: 'SubagentStart', session_id: 's1', agent_id: 'a', agent_type: 'Explore' }

test('在其他 layout 收到的內部子代理可按本機終端機、工作階段與代理身分重播，靜默不會結束工作', () => {
  const state = {}
  recordHook(state, 'codex', codex, start, 1000)
  const live = trackingSnapshot(state, [codex, claude], 100000)
  assert.deepEqual(live.agents.map(a => [a.space, a.address, a.tool, a.session, a.id, a.role, a.started]), [
    ['w1', 't1', 'codex', 's1', 'a', 'Explore', 1000],
  ])
})

test('同目錄、同名、共用終端機與重複事件都依身分區分，舊事件不能蓋過新資料', () => {
  const state = {}
  const other = terminal('t3', 'claude')
  recordHook(state, 'claude', claude, start, 1000)
  recordHook(state, 'claude', claude, { ...start, agent_id: 'b' }, 1200)
  recordHook(state, 'claude', claude, { ...start, agent_type: 'stale' }, 900)
  recordHook(state, 'claude', other, { ...start, session_id: 's2' }, 1300)
  const live = trackingSnapshot(state, [claude, other], 1500)
  assert.deepEqual(live.agents.map(a => [a.address, a.session, a.id, a.role]), [
    ['t2', 's1', 'a', 'Explore'], ['t2', 's1', 'b', 'Explore'], ['t3', 's2', 'a', 'Explore'],
  ])
})

test('只接受仍在同址存活的本機 CLI，排除遠端、Desktop、shell、未確認的終端機與重啟前事件', () => {
  for (const t of [
    { address: 'lab/t1' }, { address: '' }, { created_ms: null }, { state: 'finished' },
    { program: { key: 'codex-desktop' } }, { program: { shell: true } },
    { labels: {} },
  ]) {
    const state = {}
    const target = { ...codex, ...t }
    recordHook(state, 'codex', target, start, 1000)
    assert.deepEqual(trackingSnapshot(state, [target], 1500).agents, [])
  }
  const state = {}
  recordHook(state, 'codex', codex, start, 1000)
  for (const t of [{ created_ms: 1100 }, { foreground: { pid: 64 } }, { program: { key: 'claude' } }]) {
    assert.deepEqual(trackingSnapshot(state, [{ ...codex, ...t }], 1500).agents, [])
  }
})

test('缺少代理識別不會造出子代理，可辨認個體但缺工作階段時只保留工作區', () => {
  const state = {}
  recordHook(state, 'claude', claude, { ...start, agent_id: null }, 1000)
  recordHook(state, 'claude', claude, { ...start, session_id: null }, 1100)
  const live = trackingSnapshot(state, [claude], 1200)
  assert.deepEqual(live.agents.map(a => [a.space, a.id, a.session, a.parent]), [['w1', 'a', null, undefined]])
})

test('追蹤狀態分別呈現兩套工具的正常、未啟用、尚無資料和異常，不能只憑設定宣稱正常', () => {
  const state = {}
  const status = () => {
    const live = trackingSnapshot(state, [codex, claude], 1500)
    return [live.status, live.tools.codex, live.tools.claude]
  }
  assert.deepEqual(status(), ['unknown', 'disabled', 'disabled'])
  state.codex = {}
  assert.deepEqual(status(), ['partial', 'unknown', 'disabled'])
  state.claude = {}
  assert.deepEqual(status(), ['unknown', 'unknown', 'unknown'])
  const fresh = { hook_event_name: 'SessionStart', session_id: 's1' }
  recordHook(state, 'codex', codex, fresh, 1000)
  assert.deepEqual(status(), ['unknown', 'ok', 'unknown'])
  recordHook(state, 'claude', claude, fresh, 1100)
  assert.deepEqual(status(), ['ok', 'ok', 'ok'])
  state.claude.error = true
  assert.deepEqual(status(), ['error', 'ok', 'error'])
})

test('同一終端機重新啟動工具或重置工作階段後，晚到的回報不能回復舊身分', () => {
  const state = {}
  recordHook(state, 'codex', codex, start, 1000)
  recordHook(state, 'codex', codex, { hook_event_name: 'SessionStart', session_id: 's2' }, 1200)
  recordHook(state, 'codex', codex, start, 1300)
  const current = trackingSnapshot(state, [codex], 1400)
  assert.deepEqual(current.agents, [])
  assert.deepEqual(current.sessions.map(s => [s.address, s.session]), [['t1', 's2']])
  recordHook(state, 'codex', codex, { hook_event_name: 'SessionEnd', session_id: 's2' }, 1500)
  assert.deepEqual(trackingSnapshot(state, [codex], 1600).sessions, [])
  assert.doesNotMatch(JSON.stringify(state), /"s1"|"s2"/)
})

test('只保留已確認的工具活動類型、時間與執行者，不重播重複事件或儲存私人內容', () => {
  const state = {}
  recordHook(state, 'codex', codex, start, 1000)
  const secret = 'PRIVATE_CONTENT'
  const example = {
    hook_event_name: 'PreToolUse', session_id: 's1', agent_id: 'a',
    cwd: secret, prompt: secret, transcript_path: secret, last_assistant_message: secret,
    tool_input: { command: secret, content: secret }, tool_response: secret,
  }
  for (const [index, tool_name] of ['Read', 'apply_patch', 'Grep', 'Bash'].entries()) {
    const event = { ...example, tool_name, tool_use_id: 'call-' + index }
    recordHook(state, 'codex', codex, event, 1100 + index)
    recordHook(state, 'codex', codex, event, 1100 + index)
  }
  recordHook(state, 'claude', claude, { ...example, session_id: null, agent_id: null, tool_name: 'Glob' }, 1200)
  const live = trackingSnapshot(state, [codex, claude], 1300)
  assert.deepEqual(live.activities.map(a => [a.kind, a.space, a.id, a.session, a.at]), [
    ['read', 'w1', 'a', 's1', 1100], ['write', 'w1', 'a', 's1', 1101],
    ['search', 'w1', 'a', 's1', 1102], ['execute', 'w1', 'a', 's1', 1103],
    ['search', 'w1', null, null, 1200],
  ])
  assert.equal(live.agents.length, 1)
  assert.equal(live.agents[0].lastActivity, 'execute')
  assert.equal(live.agents[0].role, 'Explore')
  assert.doesNotMatch(JSON.stringify([state, live]), /PRIVATE_CONTENT|same|command|prompt|tool_input|transcript/)
  assert.deepEqual(trackingSnapshot(state, [codex, claude], 10000).activities, [])
})

test('以 CLI 成功委派的結果核對直接委派，先到或遲到的身分與工作名稱都能合併，不保存 prompt', () => {
  const state = {}
  recordHook(state, 'codex', codex, start, 1000)
  recordHook(state, 'codex', codex, {
    session_id: 's1', hook_event_name: 'PostToolUse', tool_name: 'spawn_agent',
    tool_input: { message: 'PRIVATE' }, tool_response: JSON.stringify({ agent_id: 'a', nickname: 'PRIVATE' }),
  }, 1100)
  recordHook(state, 'claude', claude, {
    session_id: 's2', hook_event_name: 'PostToolUse', tool_name: 'Agent', agent_id: 'b',
    tool_input: { description: '分析登入流程', prompt: 'PRIVATE' },
    tool_response: { agentId: 'c', prompt: 'PRIVATE', outputFile: 'PRIVATE' },
  }, 1200)
  recordHook(state, 'claude', claude, { ...start, session_id: 's2', agent_id: 'c' }, 1300)
  const live = trackingSnapshot(state, [codex, claude], 1500)
  assert.deepEqual(live.agents.map(a => [a.id, a.parent, a.task, a.role]), [
    ['a', null, undefined, 'Explore'], ['c', 'b', '分析登入流程', 'Explore'],
  ])
  assert.doesNotMatch(JSON.stringify([state, live]), /PRIVATE/)
})

test('保留待裁決、回應結束、恢復與成功移除的時間，不讓晚到的回應結束延後移除', () => {
  const state = {}
  const emit = (hook_event_name, at) => recordHook(state, 'codex', codex, { ...start, hook_event_name }, at)
  const agent = now => trackingSnapshot(state, [codex], now).agents[0]
  emit('SubagentStart', 1000)
  emit('PermissionRequest', 1300)
  assert.equal(agent(1400).status, 'working')
  emit('SubagentStop', 1600)
  assert.equal(agent(4600).stoppedAt, 1600)
  emit('UserPromptSubmit', 4700)
  assert.equal(agent(4700).status, 'working')
  assert.equal(agent(4700).stoppedAt, undefined)
  const close = { session_id: 's1', hook_event_name: 'PostToolUse', tool_name: 'multi_agent_v1close_agent', tool_input: { target: 'a' } }
  recordHook(state, 'codex', codex, close, 4800)
  assert.equal(agent(4800).removedAt, undefined)
  recordHook(state, 'codex', codex, { ...close, tool_response: { previous_status: 'running' } }, 5000)
  emit('SubagentStop', 5100)
  assert.equal(agent(6000).removedAt, 5000)
  assert.equal(agent(6500), undefined)
})

test('讀取本機追蹤資料時，單一工具檔案損壞不會影響另一套，也不把錯誤內容交給圖譜', async () => {
  const { readTracking } = await import('../mods/agent-map/tracking.js')
  const state = {}
  recordHook(state, 'codex', codex, start, 1000)
  for (const bad of ['PRIVATE', '{}', '{"sessions":[null]}', '{"sessions":[{"children":["PRIVATE"]}]}']) {
    const data = await readTracking(async name => name === 'codex' ? JSON.stringify(state.codex) : bad)
    const live = trackingSnapshot(data, [codex, claude], 1300)
    assert.deepEqual(live.tools, { codex: 'ok', claude: 'error' })
    assert.equal(live.agents.length, 1)
    assert.doesNotMatch(JSON.stringify(data), /PRIVATE/)
  }
})

test('沒有獨立 pane 或工作區標籤時延用 Herdr 的本機上層工作區，遺失、遠端或循環鏈結不猜測', () => {
  const state = {}
  const helper = terminal('t3', 'codex', { labels: {}, parent: 't1' })
  recordHook(state, 'codex', helper, start, 1000)
  const read = parent => trackingSnapshot(state, [helper, parent], 1500).agents.map(a => a.space)
  assert.deepEqual(read(codex), ['w1'])
  assert.deepEqual(read({ ...codex, state: 'finished' }), [])
  assert.deepEqual(read({ ...codex, labels: {}, parent: 't3' }), [])
  assert.deepEqual(read({ ...codex, address: 'lab/t1' }), [])
})

test('子代理欄位遭截斷的活動只留在工作區，不當作主代理操作或回報正常', () => {
  const state = {}
  recordHook(state, 'claude', claude, { ...start, agent_id: null, hook_event_name: 'PreToolUse', tool_name: 'Read' }, 1000)
  const live = trackingSnapshot(state, [claude], 1100)
  assert.equal(live.tools.claude, 'unknown')
  assert.deepEqual(live.agents, [])
  assert.deepEqual(live.activities.map(a => [a.kind, a.space, a.id, a.session]), [['read', 'w1', null, null]])
})

test('漏掉開始訊號仍保留回應結束回報中的角色，重複回應結束不會延長留存', () => {
  const state = {}
  const stop = { ...start, hook_event_name: 'SubagentStop' }
  recordHook(state, 'claude', claude, stop, 1000)
  recordHook(state, 'claude', claude, stop, 1100)
  const agent = trackingSnapshot(state, [claude], 1200).agents[0]
  assert.deepEqual([agent.role, agent.status, agent.stoppedAt], ['Explore', 'idle', 1000])
  assert.deepEqual(trackingSnapshot(state, [claude], 5500).agents, [])
})

test('同工具下次回報時一併清掉其他工作階段已退場的子代理與短暫活動，仍在工作的身分保留', () => {
  const state = {}
  for (const agent_id of ['a', 'b']) recordHook(state, 'claude', claude, { ...start, agent_id }, 1000)
  recordHook(state, 'claude', claude, { ...start, hook_event_name: 'PreToolUse', tool_name: 'Read' }, 1100)
  recordHook(state, 'claude', claude, { ...start, hook_event_name: 'SubagentStop' }, 1200)
  recordHook(state, 'claude', terminal('t3', 'claude'), { hook_event_name: 'SessionStart', session_id: 's2' }, 6500)
  assert.doesNotMatch(JSON.stringify(state), /"id":"a"|"kind":"read"/)
  assert.deepEqual(trackingSnapshot(state, [claude], 6500).agents.map(a => a.id), ['b'])
})

test('追蹤檔的任務、活動、狀態或關係欄位損壞只停用該來源，不傳遞未知欄位', async () => {
  const { readTracking } = await import('../mods/agent-map/tracking.js')
  const state = {}
  recordHook(state, 'codex', codex, start, 1000)
  recordHook(state, 'claude', claude, { ...start, hook_event_name: 'PreToolUse', tool_name: 'Read' }, 1100)
  const read = async feed => trackingSnapshot(await readTracking(async name =>
    JSON.stringify(name === 'codex' ? state.codex : feed)), [codex, claude], 1400)
  for (const change of [
    child => { child.task = {} }, child => { child.role = 3 }, child => { child.status = 'PRIVATE' },
    child => { child.parent = [] }, child => { child.stoppedAt = '5' }, child => { child.lastActivity = 'private' },
    (_, s) => { s.session = {} }, (_, s) => { s.activities[0].kind = 'bad' },
  ]) {
    const feed = structuredClone(state.claude)
    change(feed.sessions[0].children[0], feed.sessions[0])
    const live = await read(feed)
    assert.deepEqual(live.tools, { codex: 'ok', claude: 'error' })
    assert.deepEqual(live.agents.map(a => a.tool), ['codex'])
  }
  state.claude.sessions[0].children[0].private = 'PRIVATE'
  state.claude.sessions[0].activities[0].command = 'PRIVATE'
  const live = await read(state.claude)
  assert.equal(live.agents.length, 2)
  assert.doesNotMatch(JSON.stringify(live), /PRIVATE/)
})

test('PermissionRequest 仍可由既有 hook 自動核准，有可歸屬的實際提示才顯示需要處理', () => {
  for (const tool of ['codex', 'claude']) {
    const state = {}
    const term = tool === 'claude' ? claude : codex
    const emit = (at, event) => recordHook(state, tool, term, { ...start, ...event }, at)
    const status = at => trackingSnapshot(state, [term], at).agents[0].status
    emit(1000, {})
    emit(1100, { hook_event_name: 'PermissionRequest' })
    assert.equal(status(3500), 'working')
    emit(4000, { hook_event_name: 'PostToolUse' })
    assert.equal(status(4100), 'working')
    if (tool === 'claude') {
      emit(4200, { hook_event_name: 'Notification', notification_type: 'permission_prompt', agent_id: undefined })
      assert.equal(status(4300), 'working')
      emit(4400, { hook_event_name: 'Notification', notification_type: 'permission_prompt' })
      assert.equal(status(4500), 'blocked')
      emit(4600, { hook_event_name: 'PostToolUse' })
      assert.equal(status(4700), 'working')
    }
  }
})

test('執行指令的短脈衝與讀檔活動依各自有效時間退出快照', () => {
  const state = {}
  for (const tool_name of ['Bash', 'Read']) {
    recordHook(state, 'codex', codex, { hook_event_name: 'PreToolUse', session_id: 's1', tool_name }, 1000)
  }
  const active = now => trackingSnapshot(state, [codex], now).activities.map(a => a.kind)
  assert.deepEqual(active(1899), ['execute', 'read'])
  assert.deepEqual(active(1900), ['read'])
  assert.deepEqual(active(2500), [])
})
