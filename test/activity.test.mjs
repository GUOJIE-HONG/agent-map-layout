import test from 'node:test'
import assert from 'node:assert/strict'
import { MapInput } from '../mods/agent-map/gestures.js'
import { buildMap, nodeKey } from '../mods/agent-map/graph.js'
import { arrange, project, projectSurface, viewport } from '../mods/agent-map/projection.js'
import { recordHook, trackingSnapshot } from '../mods/agent-map/tracking.js'

const frame = viewport(1280, 744)
const spaces = ['accounts', 'checkout', 'docs'].map(id => ({ id, active: id === 'checkout' }))
const terminals = ['checkout', 'checkout', 'docs'].map((space, i) => ({
  address: 't' + i, created_ms: 10, foreground: { pid: 55 + i }, state: 'live',
  labels: { 'herdr.space': space }, program: { key: 'codex' }, title: 'Verify',
}))

function replay(key = 'codex') {
  const live = terminals.map(t => ({ ...t, program: { key } }))
  const input = new MapInput()
  const state = {}
  function emit(i, at, event) {
    recordHook(state, key, live[i], { session_id: 'demo' + i, ...event }, at)
  }
  function draw(now, options) {
    const tracking = trackingSnapshot(state, live, now)
    const map = buildMap({ spaces, terminals: live, agents: [], tracking, now })
    input.update(map, frame, options)
    return input.globes(now)
  }
  return { input, emit, draw }
}

const tool = (tool_name, agent_id) => ({ hook_event_name: 'PreToolUse', tool_name, agent_id })

test('只有主代理時可分辨四種活動，光效消失後只有原本的節點可以選取', () => {
  const { emit, draw, input } = replay()
  for (const name of ['Read', 'Edit', 'Grep', 'Bash']) emit(2, 1000, tool(name))
  const page = draw(1300).find(p => p.space.id === 'docs')
  assert.equal(page.space.nodes.length, 1)
  assert.deepEqual(page.trails.map(t => [t.target, t.kind]), [
    ['t2', 'read'], ['t2', 'write'], ['t2', 'search'], ['t2', 'execute'],
  ])
  input.key('right')
  const nodes = input.current.nodes
  const points = project(nodes, arrange(nodes), frame, input.view)
  input.press(frame, points)
  assert.equal(input.release(frame)?.node.address, 't2')
  assert.equal(draw(2600).find(p => p.space.id === 'docs').trails.length, 0)
})

test('同名終端機的同名子代理分開發光，只有工作區的活動留在那顆球體', () => {
  const { emit, draw } = replay()
  for (const i of [0, 1, 2]) emit(i, 1000, { hook_event_name: 'SubagentStart', agent_id: 'a', agent_type: 'Explore' })
  emit(0, 4000, tool('Read', 'a'))
  emit(1, 4050, tool('Edit', 'a'))
  emit(1, 4100, { ...tool('Grep'), agent_type: 'Explore' })
  emit(2, 4120, { ...tool('Bash'), session_id: null })
  const [accounts, checkout, docs] = draw(4400)
  const children = checkout.space.nodes.filter(n => n.id === 'a')
  const target = host => nodeKey(children.find(n => n.host === host))
  assert.deepEqual(checkout.trails.map(t => [t.target, t.kind]), [
    [target('t0'), 'read'], [target('t1'), 'write'], [null, 'search'],
  ])
  assert.deepEqual(docs.trails.map(t => [t.target, t.kind]), [[null, 'execute']])
  assert.deepEqual(accounts.trails, [])
  assert.deepEqual(children.map(n => n.lastActivity), ['read', 'write'])
})

test('晚到的委派只沿已確認的線發光，退場沿原線回流，無連線時不猜方向', () => {
  const { emit, draw } = replay()
  for (const agent_id of ['a', 'b']) emit(0, 1000, { hook_event_name: 'SubagentStart', agent_id })
  const checkout = at => draw(at).find(p => p.space.id === 'checkout')
  assert.deepEqual(checkout(1200).trails, [])
  emit(0, 5000, { hook_event_name: 'PostToolUse', tool_name: 'spawn_agent',
    agent_id: 'a', tool_response: { agent_id: 'b' } })
  const page = checkout(5300)
  const [a, b] = page.space.nodes.filter(n => n.id).map(nodeKey)
  assert.deepEqual(page.trails.map(t => [t.source, t.target, t.kind]), [[a, b, 'delegate']])
  assert.deepEqual(checkout(6900).trails, [])
  emit(1, 7000, { hook_event_name: 'SubagentStart', agent_id: 'c', session_id: null })
  for (const [i, agent_id] of [[0, 'b'], [1, 'c']]) {
    emit(i, 7100, { hook_event_name: 'SubagentStop', agent_id, session_id: i ? null : 'demo0' })
  }
  assert.deepEqual(checkout(10099).trails, [])
  const leaving = checkout(10500)
  assert.equal(leaving.space.departing.length, 2)
  assert.deepEqual(leaving.trails.map(t => [t.source, t.target, t.kind]), [[b, a, 'return']])
  emit(0, 10700, { hook_event_name: 'SubagentStart', agent_id: 'b' })
  assert.deepEqual(checkout(10900).trails, [])
})

test('同代理的大量活動合併，直屬、歸屬、工作狀態和拖曳後的選取都保留', () => {
  const { input, emit, draw } = replay('claude')
  emit(0, 1000, { hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_response: { agentId: 'a' } })
  emit(0, 1100, { hook_event_name: 'SubagentStart', agent_id: 'b' })
  for (let i = 0; i < 240; i++) emit(0, 3000 + i * 4, tool('Read', 'a'))
  emit(0, 4000, tool('Read', 'b'))
  emit(0, 4100, tool('Bash', 'a'))
  emit(0, 4200, { hook_event_name: 'Notification', notification_type: 'permission_prompt', agent_id: 'b' })
  const page = draw(4300)[1]
  const [a, b] = page.space.nodes.filter(n => n.id)
  assert.deepEqual(page.space.nodes.map(n => [n.relation, n.status]), [
    [null, 'unknown'], [null, 'unknown'], ['delegation', 'working'], ['ownership', 'blocked'],
  ])
  assert.ok(page.trails.length < 10)
  assert.deepEqual(new Set(page.trails.map(t => t.target + t.kind)), new Set([
    nodeKey(a) + 'read', nodeKey(a) + 'execute', nodeKey(b) + 'read',
  ]))
  const before = projectSurface(frame, input.view)
  input.press(frame)
  input.move({ x: frame.x + 50, y: frame.y + 32 })
  draw(4350)
  assert.equal(input.release({ x: frame.x + 70, y: frame.y + 45 }), undefined)
  assert.notDeepEqual(projectSurface(frame, input.view), before)
  const nodes = input.current.nodes
  const points = project(nodes, arrange(nodes), frame, input.view)
  const hit = points.find(p => p.node.id === 'b')
  input.press(hit, points)
  assert.equal(input.release(hit).node.id, 'b')
})

test('降低動態效果與滿版 session 不播光效，回圖可直接到站、看到連線和狀態、點選代理', () => {
  const { emit, draw, input } = replay('claude')
  emit(2, 1000, { hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_response: { agentId: 'a' } })
  emit(2, 1050, tool('Grep', 'a'))
  emit(2, 1100, { hook_event_name: 'Notification', notification_type: 'permission_prompt', agent_id: 'a' })
  for (const options of [{ session: true }, { reduced: true }]) {
    const page = draw(1200, options).find(g => g.space.id === 'docs')
    assert.deepEqual(page.trails, [])
  }
  input.wheel({ delta: { x: -75, y: 0 }, touch_phase: 'started' }, 1210)
  const page = input.globes(1210).find(g => g.space.id === 'docs')
  assert.equal(page.x, frame.x)
  const { nodes } = page.space
  assert.equal(nodes.length, 2)
  const points = project(nodes, arrange(nodes), frame, input.view)
  const hit = points.find(p => p.node.id === 'a')
  input.press(hit, points)
  const { node } = input.release(hit)
  assert.deepEqual([node.id, node.parent, node.relation, node.status], ['a', 't2', 'delegation', 'blocked'])
})

test('單份快照也能讓活動自然退場，不等待下一筆追蹤資料', () => {
  const { input, emit, draw } = replay()
  emit(0, 1000, tool('Read'))
  emit(0, 1100, tool('Bash'))
  assert.deepEqual(draw(1300)[1].trails.map(t => t.kind), ['read', 'execute'])
  assert.deepEqual(input.globes(2200)[1].trails.map(t => t.kind), ['read'])
  assert.deepEqual(input.globes(2600)[1].trails, [])
})
