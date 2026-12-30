import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMap } from '../mods/agent-map/graph.js'
import { arrange, project, viewport } from '../mods/agent-map/projection.js'
import { recordHook, trackingSnapshot } from '../mods/agent-map/tracking.js'

const spaces = [{ id: 'w1', active: true }, { id: 'w2' }]
const terminal = (address, key = 'codex', space = 'w1') => ({
  address, created_ms: 100, state: 'live', foreground: { pid: 52 },
  program: { key, name: key === 'codex' ? 'Codex' : 'Claude Code', agent: true },
  labels: { 'herdr.space': space }, cwd: '/same', title: 'Verify',
})
const codex = terminal('t1')
const claude = terminal('t2', 'claude')
const start = (agent_id, agent_type = 'Explore') => ({ hook_event_name: 'SubagentStart', agent_id, agent_type })

function replay(...terminals) {
  const state = {}
  return {
    emit(t, at, event) {
      recordHook(state, t.program.key, t, { session_id: 'session-' + t.address, ...event }, at)
    },
    read(now, agents = [], live = terminals) {
      return buildMap({ spaces, terminals: live, agents, tracking: trackingSnapshot(state, live, now), now })
    },
  }
}

test('一個終端機、一主五子只計六個代理，Herdr 與 CLI 回報合併，工具活動與普通終端機不佔節點', () => {
  const lead = { ...codex, status: 'working' }
  const shell = { ...terminal('t3'), program: { shell: true } }
  const { emit, read } = replay(lead, shell)
  for (const id of ['a', 'b', 'c', 'd', 'e']) emit(lead, 1000, start(id))
  emit(lead, 1100, start('a'))
  emit(lead, 1200, { hook_event_name: 'PreToolUse', tool_name: 'Read', agent_id: 'b' })
  emit(lead, 1300, { hook_event_name: 'PreToolUse', tool_name: 'Grep' })
  const [space] = read(1400, [{ space: 'w1', address: 't1', status: 'working' }])
  assert.equal(space.nodes.length, 6)
  assert.deepEqual(space.shells.map(t => t.address), ['t3'])
  const [main, ...children] = space.nodes
  assert.equal(main.address, 't1')
  assert.equal(main.session, 'session-t1')
  assert.deepEqual(children.map(n => n.id).sort(), ['a', 'b', 'c', 'd', 'e'])
  assert.ok(children.every(n => n.kind === 'internal' && n.address == null && n.owner === 't1'))
  assert.equal(children.find(n => n.id === 'b').lastActivity, 'read')
})

test('同目錄同名的工作階段和同角色的子代理各保留身分，晚到的任務名稱不改變身分或狀態', () => {
  const other = terminal('t3', 'claude')
  const { emit, read } = replay(claude, other)
  emit(claude, 1000, start('a'))
  emit(claude, 1001, start('b'))
  emit(claude, 1002, start('c'))
  emit(other, 1003, start('a'))
  const children = now => read(now)[0].nodes.filter(n => n.kind === 'internal')
  const before = children(1100)
  assert.deepEqual(before.map(n => n.name), ['Explore #1', 'Explore #2', 'Explore #3', 'Explore #4'])
  assert.equal(new Set(before.map(n => n.key)).size, 4)
  emit(claude, 1200, { ...start('a'), hook_event_name: 'Notification', notification_type: 'permission_prompt' })
  emit(claude, 1300, {
    hook_event_name: 'PostToolUse', tool_name: 'Agent',
    tool_response: { agentId: 'a' }, tool_input: { description: '分析登入流程' },
  })
  emit(claude, 1100, start('a', 'stale'))
  const after = children(1500)
  assert.deepEqual(after.map(n => n.key), before.map(n => n.key))
  assert.deepEqual(after.map(n => [n.name, n.role, n.status, n.owner]), [
    ['分析登入流程', 'Explore', 'blocked', 't2'], ['Explore #2', 'Explore', 'working', 't2'],
    ['Explore #3', 'Explore', 'working', 't2'], ['Explore #4', 'Explore', 'working', 't3'],
  ])
  const [replacement] = read(1600, [], [{ ...claude, foreground: { pid: 99 } }, other])
  assert.deepEqual(replacement.nodes.filter(n => n.kind === 'internal').map(n => n.owner), ['t3'])
})

const delegate = (id, parent) => ({
  hook_event_name: 'PostToolUse', tool_name: 'spawn_agent', agent_id: parent,
  tool_response: JSON.stringify({ agent_id: id }),
})

test('甲派乙、乙派丙，確認直接委派者後用一條委派線替換原本的歸屬線', () => {
  const { emit, read } = replay(codex)
  emit(codex, 1000, start('c', 'reviewer'))
  emit(codex, 1100, start('b'))
  emit(codex, 1200, delegate('b'))
  const [before] = read(1300)
  const child = before.nodes.find(n => n.id === 'c')
  assert.deepEqual([child.owner, child.parent, child.relation], ['t1', 't1', 'ownership'])
  emit(codex, 1400, delegate('c', 'b'))
  const [after] = read(1500)
  const [, middle, last] = after.nodes
  assert.equal(after.nodes.length, 3)
  assert.deepEqual([middle.id, middle.parent, middle.relation], ['b', 't1', 'delegation'])
  assert.deepEqual([last.key, last.owner, last.parent, last.relation],
    [child.key, 't1', middle.key, 'delegation'])
})

const frame = viewport(1280, 740)

test('只有工作區的子代理獨立投影，跨工作區同名同 ID 不連線，球心只並列主代理', () => {
  const remote = terminal('t3', 'codex', 'w2')
  const { emit, read } = replay(codex, claude, remote)
  emit(remote, 900, start('b'))
  emit(codex, 1000, start('a'))
  emit(codex, 1100, delegate('a', 'b'))
  emit(codex, 1200, { ...start('unknown'), session_id: null })
  emit(claude, 1300, start('b'))
  const [here, there] = read(1500)
  assert.deepEqual(there.nodes.map(n => n.owner), [undefined, 't3'])
  const points = project(here.nodes, arrange(here.nodes), frame)
  const unknown = points.find(p => p.node.id === 'unknown')
  assert.deepEqual([unknown.node.owner, unknown.node.parent, unknown.node.relation], [null, null, null])
  const a = points.find(p => p.node.id === 'a')
  assert.deepEqual([a.node.parent, a.node.relation], ['t1', 'ownership'])
  assert.equal(new Set(points.map(p => p.x + ',' + p.y)).size, 5)
  const cores = points.filter(p => p.node.address)
  assert.ok(cores[0].x < frame.x && cores[1].x > frame.x)
  assert.ok(points.filter(p => !p.node.address).every(p =>
    p.r < cores[0].r && Math.hypot(p.x - frame.x, p.y - frame.y) > frame.radius * 0.5))
})

function close(id) {
  return {
    hook_event_name: 'PostToolUse', tool_name: 'multi_agent_v1close_agent',
    tool_input: { target: id }, tool_response: { previous_status: 'running' },
  }
}

function draw(space, previous) {
  const nodes = [...space.nodes, ...space.departing]
  const coords = arrange(nodes, previous)
  const points = project(nodes, coords, frame)
  return { coords, points, child: points.find(p => p.node.id === 'a') }
}

test('明確移除立刻退出計數與互動，原本的節點與委派線保留 1.5 秒淡出', () => {
  const { emit, read } = replay(codex)
  emit(codex, 1000, start('a'))
  emit(codex, 1100, delegate('a'))
  emit(codex, 2000, close('a'))
  emit(codex, 2100, close('a'))
  for (const [at, opacity] of [[2000, 1], [2750, 0.5], [3499, 1 / 1500]]) {
    const [space] = read(at)
    assert.deepEqual(space.nodes.map(n => n.address), ['t1'])
    const { child } = draw(space)
    assert.equal(child.interactive, false)
    assert.equal(child.node.relation, 'delegation')
    assert.equal(child.node.parent, 't1')
    assert.ok(Math.abs(child.opacity - opacity) < 0.001)
  }
  assert.equal(draw(read(3500)[0]).points.length, 1)
})

const stop = { ...start('a'), hook_event_name: 'SubagentStop' }

test('靜默不啟動倒數，回應結束不代表成功，等待 3 秒才淡出，晚到的移除不重啟淡出', () => {
  const { emit, read } = replay(codex)
  emit(codex, 1000, start('a'))
  assert.equal(draw(read(90000)[0]).child.node.status, 'working')
  emit(codex, 100000, stop)
  emit(codex, 100100, stop)
  const waiting = draw(read(102999)[0]).child
  assert.deepEqual([waiting.interactive, waiting.node.status, waiting.node.stoppedAt], [true, 'idle', 100000])
  assert.equal(draw(read(103000)[0]).child.interactive, false)
  emit(codex, 103750, close('a'))
  assert.equal(draw(read(103750)[0]).child.opacity, 0.5)
  assert.equal(draw(read(104500)[0]).child, undefined)
})

test('等待與淡出中恢復活動都在原位亮起，晚到的舊回報不得再次移除', () => {
  const { emit, read } = replay(codex)
  emit(codex, 1000, start('a'))
  const before = draw(read(1000)[0])
  emit(codex, 1100, stop)
  emit(codex, 4000, start('a'))
  assert.equal(draw(read(4200)[0]).child.interactive, true)
  emit(codex, 4300, stop)
  emit(codex, 4400, close('a'))
  emit(codex, 4500, start('b'))
  const during = draw(read(4600)[0], before.coords)
  assert.equal(during.child.interactive, false)
  emit(codex, 4700, { ...start('a'), hook_event_name: 'PreToolUse', tool_name: 'Read' })
  emit(codex, 4350, stop)
  emit(codex, 4750, delegate('a', 'b'))
  const after = draw(read(4800)[0], during.coords)
  assert.equal(after.points.length, 3)
  assert.deepEqual([after.child.x, after.child.y, after.child.opacity, after.child.interactive],
    [before.child.x, before.child.y, 1, true])
  assert.equal(after.child.node.status, 'working')
  emit(codex, 5000, stop)
  const fading = draw(read(8200)[0], after.coords)
  emit(codex, 8300, start('a'))
  const resumed = draw(read(8400)[0], fading.coords)
  assert.deepEqual([resumed.child.x, resumed.child.y, resumed.child.interactive],
    [before.child.x, before.child.y, true])
  assert.equal(resumed.child.node.key, before.child.node.key)
})

test('委派結果和開始事件逆序抵達時，補齊角色與任務名稱，保留較新的狀態', () => {
  const { emit, read } = replay(claude)
  emit(claude, 1000, { hook_event_name: 'SessionStart' })
  emit(claude, 1200, {
    hook_event_name: 'PostToolUse', tool_name: 'Agent',
    tool_response: { agentId: 'a' }, tool_input: { description: '分析登入流程' },
  })
  emit(claude, 1300, { hook_event_name: 'Notification', notification_type: 'permission_prompt', agent_id: 'a' })
  emit(claude, 1100, start('a'))
  const [space] = read(1400)
  assert.equal(space.nodes.length, 2)
  const [, child] = space.nodes
  assert.deepEqual([child.name, child.role, child.status, child.started], ['分析登入流程', 'Explore', 'blocked', 1100])
})

test('同一程序的同一子代理補齊歸屬後只保留一個節點，原本不確定的工作區活動不補掛', () => {
  const { emit, read } = replay(claude)
  emit(claude, 1000, { ...start('a'), session_id: null })
  emit(claude, 1100, { hook_event_name: 'PreToolUse', tool_name: 'Read', session_id: null })
  emit(claude, 1200, { hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_response: { agentId: 'a' } })
  emit(claude, 1300, { ...start('a'), session_id: null, hook_event_name: 'Notification', notification_type: 'permission_prompt' })
  const [space] = read(1400)
  assert.equal(space.nodes.length, 2)
  const [, child] = space.nodes
  assert.deepEqual([child.owner, child.relation, child.role, child.status, child.lastActivity],
    ['t2', 'delegation', 'Explore', 'blocked', undefined])
})

test('互相矛盾的直接委派不形成循環，仍可看出已確認的工作階段歸屬', () => {
  const { emit, read } = replay(codex)
  emit(codex, 1000, delegate('a', 'b'))
  emit(codex, 1100, delegate('b', 'a'))
  emit(codex, 1200, delegate('c', 'c'))
  const [space] = read(1300)
  assert.equal(draw(space).points.length, 4)
  for (const n of space.nodes.slice(1)) assert.deepEqual([n.parent, n.relation], ['t1', 'ownership'])
})

test('CLI 工作階段由 Herdr 程序確認時保留主代理，仍存活的獨立子代理回報完成也保留操作入口', () => {
  const main = { ...codex, pid: 199, foreground: null }
  const helper = { ...terminal('t4'), parent: 't1', status: 'done', title: 'Explore #1' }
  const { emit, read } = replay(main, helper)
  emit(main, 1000, start('a'))
  emit(main, 1200, stop)
  const [active] = read(1500)
  assert.equal(active.nodes.length, 3)
  assert.equal(active.nodes.find(n => n.id === 'a').owner, 't1')
  const [later] = read(8000)
  assert.deepEqual(later.nodes.map(n => [n.address, n.status, n.parent]), [
    ['t1', 'unknown', null], ['t4', 'idle', 't1'],
  ])
})

test('不同子代理逆序回報不會被同一程序較晚的第一筆或未知歸屬事件擋掉', () => {
  for (const known of [false, true]) {
    const { emit, read } = replay(codex)
    if (known) emit(codex, 1000, { hook_event_name: 'SessionStart' })
    emit(codex, 1200, known ? { ...start('b'), session_id: null } : start('b'))
    emit(codex, 1100, start('a'))
    assert.deepEqual(read(1300)[0].nodes.filter(n => n.id).map(n => n.id).sort(), ['a', 'b'])
  }
})

test('先收到移除或退場資料已清除，舊的開始與遲到的委派結果都不會復活子代理', () => {
  for (const reason of ['missing', 'removed', 'stopped']) {
    const { emit, read } = replay(codex)
    emit(codex, 100, { hook_event_name: 'SessionStart' })
    if (reason !== 'missing') emit(codex, 500, start('a'))
    emit(codex, 1000, reason === 'stopped' ? stop : close('a'))
    emit(codex, 5600, { hook_event_name: 'PreToolUse', tool_name: 'Read' })
    emit(codex, 800, start('a'))
    emit(codex, 6100, delegate('a'))
    emit(codex, 6300, stop)
    assert.equal(read(6400)[0].nodes.length, 1)
    assert.equal(read(300000)[0].nodes.length, 1)
    emit(codex, 300100, start('a'))
    assert.equal(read(300200)[0].nodes.length, 2)
  }
})

test('Claude Code 自訂主代理的角色由工作階段開始確認，讀檔和直接委派歸屬正確', () => {
  const { emit, read } = replay(claude)
  const main = { agent_type: 'security-reviewer' }
  emit(claude, 1000, { ...main, hook_event_name: 'SessionStart' })
  emit(claude, 1100, { ...main, hook_event_name: 'PreToolUse', tool_name: 'Read' })
  emit(claude, 1200, start('a'))
  emit(claude, 1250, { ...main, hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_response: { agentId: 'a' } })
  const [space] = read(1300)
  assert.equal(space.trails[0].target, 't2')
  assert.equal(space.nodes[1].relation, 'delegation')
  emit(claude, 1400, { hook_event_name: 'PreToolUse', tool_name: 'Grep', agent_type: 'Explore' })
  assert.equal(read(1500)[0].trails[1].target, null)
})
