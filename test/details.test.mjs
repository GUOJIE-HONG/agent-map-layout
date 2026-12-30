import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMap } from '../mods/agent-map/graph.js'
import { SessionRoute } from '../mods/agent-map/session.js'
import { recordHook, trackingSnapshot } from '../mods/agent-map/tracking.js'

const host = {
  address: 't1', created_ms: 100, state: 'live', foreground: { pid: 42 },
  labels: { 'herdr.space': 'demo' }, program: { key: 'codex', name: 'Codex' }, title: '同名示例',
}
const other = { ...host, address: 't2' }
const spaces = [{ id: 'demo', active: true }]

function replay(key = 'codex') {
  const lead = { ...host, program: { key } }
  const route = new SessionRoute()
  const state = {}
  const emit = (at, event, terminal = lead) =>
    recordHook(state, key, terminal, { session_id: 'main', agent_id: 'a', ...event }, at)
  const read = (now, terminals = [lead, other], layout = 'ready') => {
    const tracking = trackingSnapshot(state, terminals, now)
    const map = buildMap({ spaces, agents: [], terminals, tracking, now })
    return route.observe({ map, tracking, machines: [{ name: null, layout }], terminals, now })
  }
  emit(1000, { hook_event_name: 'SubagentStart', agent_type: 'Explore' })
  return { route, emit, read, state }
}

const child = live => live.map[0].nodes.find(node => node.id === 'a')

test('點選沒有獨立終端機的內部子代理先顯示詳情，明確選擇主代理才進入已確認的 session', () => {
  const { route, read } = replay()
  const target = child(read(1100))
  const { details, warning } = route.open(target, read(1200))
  assert.equal(warning, undefined)
  assert.equal(route.session, undefined)
  assert.equal(details.name, 'Explore #1')
  assert.equal(details.owner.address, 't1')
  assert.equal(route.open(details.owner, read(1250)).session.address, 't1')
  assert.equal(route.details, undefined)
})

test('詳情隨狀態及耗時更新，僅列工具提供的任務名稱及該子代理可確認的最近活動類型', () => {
  const { route, emit, read } = replay('claude')
  const live = read(1100)
  route.open(child(live), live)
  emit(1200, { hook_event_name: 'PostToolUse', tool_name: 'Agent', agent_id: undefined,
    tool_input: { description: '檢查登入流程', message: 'private prompt' }, tool_response: { agentId: 'a' } })
  emit(1300, { hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { path: 'private file' } })
  emit(1400, { hook_event_name: 'PreToolUse', tool_name: 'Write', agent_id: 'b' })
  emit(1500, { hook_event_name: 'PreToolUse', tool_name: 'Bash', agent_id: undefined, session_id: undefined })
  emit(1600, { hook_event_name: 'Notification', notification_type: 'permission_prompt', tool_input: { command: 'private command' } })
  read(6200)
  const { name, tool, role, status, elapsed, lastActivity } = route.details
  assert.deepEqual({ name, tool, role, status, elapsed, lastActivity }, {
    name: '檢查登入流程', tool: 'Claude Code', role: 'Explore', status: '需要處理', elapsed: 5200, lastActivity: '讀檔',
  })
  assert.doesNotMatch(JSON.stringify(route.details), /private/)
})

test('閱讀中的子代理結束回應仍等三秒，退場後保留最後資訊，關閉後舊通知不能重開', () => {
  const { route, emit, read } = replay()
  const target = child(read(1100))
  route.open(target, read(1200))
  emit(1800, { hook_event_name: 'PreToolUse', tool_name: 'Grep' })
  emit(2000, { hook_event_name: 'SubagentStop' })
  read(4999)
  assert.equal(route.details.status, '回應結束')
  read(5000)
  assert.equal(route.details.status, '已結束')
  assert.equal(route.details.lastActivity, '搜尋')
  assert.equal(route.details.ownerAddress, 't1')
  assert.equal(route.details.owner, undefined)
  assert.equal(route.details.elapsed, 1000)
  read(6800)
  assert.equal(route.details.elapsed, 1000)
  route.closeDetails()
  assert.match(route.open(target, read(7000)).warning, /子代理/)
  assert.equal(route.details, undefined)
  emit(7300, { hook_event_name: 'SubagentStart', agent_type: 'Explore' })
  assert.ok(route.open(target, read(7400)).warning)
  assert.equal(route.details, undefined)
})

test('同一程序換了 CLI 工作階段，原來的「前往主代理」失效，不能改開同名工作', () => {
  const { route, emit, read } = replay()
  const live = read(1100)
  const { details } = route.open(child(live), live)
  emit(1200, { hook_event_name: 'SessionStart', agent_id: undefined, session_id: 'replacement' })
  const result = route.open(details.owner, read(1300))
  assert.match(result.warning, /重新選取/)
  assert.equal(route.session, undefined)
  assert.equal(route.details.owner, undefined)
})

test('失聯時保留已讀詳情但不宣稱工作結束，不可開主代理或使用失聯前的目標', () => {
  const { route, read } = replay()
  const before = read(1100)
  const { details } = route.open(child(before), before)
  const offline = read(1200, [host, other], 'unavailable')
  assert.match(route.open(details.owner, offline).warning, /連線/)
  assert.equal(route.details.status, '無法確認狀態')
  assert.equal(route.details.owner, undefined)
  const after = read(1300)
  assert.ok(route.open(child(before), after).warning)
  assert.ok(route.open(details.owner, after).warning)
  assert.equal(route.session, undefined)
})

test('明確移除時凍結最後一筆活動與耗時，歸屬不明的子代理沒有前往主代理的入口', () => {
  const { route, emit, read } = replay()
  emit(1200, { hook_event_name: 'SubagentStart', agent_id: 'b', agent_type: 'Explore', session_id: undefined })
  const live = read(1400)
  const target = live.map[0].nodes.find(n => n.id === 'b')
  const { details } = route.open(target, live)
  assert.equal(details.owner, undefined)
  assert.equal(details.ownerAddress, undefined)
  assert.equal(details.lastActivity, undefined)
  emit(1600, { hook_event_name: 'PreToolUse', tool_name: 'Bash', agent_id: 'b', session_id: undefined })
  emit(1800, { hook_event_name: 'PostToolUse', tool_name: 'close_agent', agent_id: undefined,
    session_id: undefined, tool_input: { target: 'b' }, tool_response: { previous_status: 'running' } })
  read(2000)
  assert.equal(route.details.status, '已結束')
  assert.equal(route.details.elapsed, 600)
  assert.equal(route.details.lastActivity, '執行指令')
})

test('同一角色有多個子代理時，前一位退場不會讓排隊通知與詳情的編號互相對不上', () => {
  const { route, read, emit } = replay()
  emit(1100, { hook_event_name: 'SubagentStart', agent_id: 'b', agent_type: 'Explore' })
  const first = read(1200)
  const target = first.map[0].nodes.find(n => n.id === 'b')
  assert.equal(target.name, 'Explore #2')
  emit(1300, { hook_event_name: 'PostToolUse', tool_name: 'close_agent', agent_id: undefined,
    tool_input: { target: 'a' }, tool_response: { previous_status: 'running' } })
  const after = read(3000)
  assert.equal(route.open(target, after).details.name, 'Explore #2')
  emit(3100, { hook_event_name: 'SubagentStart', agent_id: 'c', agent_type: 'Explore' })
  const updated = read(3200)
  const peers = updated.map[0].nodes.filter(n => n.role === 'Explore')
  assert.equal(new Set(peers.map(n => n.name)).size, 2)
  assert.equal(route.details.name, 'Explore #2')
})

test('兩個同名任務的詳情也能靠代理角色與編號對照圖上的節點', () => {
  const { route, read, emit } = replay()
  emit(1100, { hook_event_name: 'SubagentStart', agent_id: 'b', agent_type: 'Explore' })
  for (const id of ['a', 'b']) emit(1200, {
    hook_event_name: 'PostToolUse', tool_name: 'spawn_agent', agent_id: undefined,
    tool_input: { task_name: '檢查登入流程' }, tool_response: { agent_id: id },
  })
  const first = read(1300)
  const target = first.map[0].nodes.find(n => n.id === 'b')
  const { details } = route.open(target, first)
  assert.equal(details.name, '檢查登入流程')
  assert.equal(details.role, 'Explore #2')
})

test('追蹤暫時無法讀取時保留 Herdr 已核實的同程序滿版，舊面板不能改開未確認工作', () => {
  const { route, read, emit, state } = replay()
  const first = read(1100)
  const target = route.open(child(first), first).details.owner
  assert.equal(route.open(target, first).session.address, 't1')
  state.codex.error = true
  assert.equal(route.check(read(1200)).session?.address, 't1')
  assert.ok(route.open(target, read(1210)).warning)
  state.codex.error = false
  emit(1300, { hook_event_name: 'SessionStart', agent_id: undefined, session_id: 'replacement' })
  assert.ok(route.check(read(1400)).warning)
})

test('同一子代理補齊歸屬後保持原讀取中的詳情和選取，另一工作階段仍不可重用', () => {
  const { route, emit, read } = replay()
  emit(1050, { hook_event_name: 'SubagentStart', agent_id: 'b', agent_type: 'Explore', session_id: null })
  const first = read(1100)
  const original = first.map[0].nodes.find(n => n.id === 'b')
  assert.equal(route.open(original, first).details.owner, undefined)
  emit(1150, { hook_event_name: 'PostToolUse', tool_name: 'spawn_agent', agent_id: undefined,
    tool_response: { agent_id: 'b' } })
  const live = read(1200)
  assert.equal(route.details.status, '執行中')
  assert.equal(route.details.owner.address, 't1')
  assert.equal(route.open(original, live).details.name, 'Explore #2')
  emit(1300, { hook_event_name: 'SessionStart', session_id: 'new', agent_id: undefined })
  emit(1350, { hook_event_name: 'SubagentStart', agent_id: 'b', session_id: 'new' })
  assert.ok(route.open(original, read(1400)).warning)
})
