import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMap } from '../mods/agent-map/graph.js'
import { SessionRoute } from '../mods/agent-map/session.js'

const spaces = [{ id: 'demo', name: 'Atlas', active: true }, { id: 'lab/demo', name: 'Studio', machine: 'lab' }]
const agents = ['t1', 't2', 'lab/t1'].map(address => ({
  address, space: address.startsWith('lab/') ? 'lab/demo' : 'demo',
  tab: 'review', pane: 'pane-' + address, status: 'blocked', title: 'Review',
}))
const terminal = address => ({
  address, state: 'live', status: 'blocked', created_ms: 1798612978921, title: 'Review',
  program: { name: 'Codex', agent: true, shell: false }, report: { app: 'codex' },
})
const child = { ...terminal('t3'), parent: 't1' }
function live(helper = child, remote = 'ready') {
  const terminals = [...agents.map(a => terminal(a.address)), helper]
  const map = buildMap({ spaces, agents, terminals })
  const machines = [{ name: null, layout: 'ready' }, { name: 'lab', layout: remote }]
  return { map, machines, terminals }
}

test('同名、同 tab 的工作與另一台機器的同號 agent 都以完整地址開啟', () => {
  const route = new SessionRoute()
  const { map } = live()
  const sessions = [...map[0].nodes, ...map[1].nodes].map(n => route.open(n, live()).session.address)
  assert.deepEqual(sessions, ['t1', 't2', 't3', 'lab/t1'])
})

test('點擊後、進入前無 pane 子任務已退出，留在地圖說明原因，不退到父任務', () => {
  const route = new SessionRoute()
  const target = live().map[0].nodes.find(n => n.address === 't3')
  const result = route.open(target, live({ ...child, state: 'finished' }))
  assert.equal(result.session, undefined)
  assert.match(result.warning, /結束/)
})

test('同一地址變成 shell，即使 agent 列表仍在也不可開啟，保留正在工作的 session', () => {
  const route = new SessionRoute()
  const [source, target] = live().map[0].nodes
  route.open(source, live())
  const snapshot = live()
  Object.assign(snapshot.terminals[1], { program: { shell: true, agent: false, name: 'sh' }, report: null })
  snapshot.map = buildMap({ spaces, agents, terminals: snapshot.terminals })
  const result = route.open(target, snapshot)
  assert.equal(result.session.address, 't1')
  assert.match(result.warning, /原來的 agent/)
})

test('位址、名稱與工具相同，也不能開啟後來佔用同地址的新工作', () => {
  const route = new SessionRoute()
  const target = live().map[0].nodes.find(n => n.address === 't3')
  const result = route.open(target, live({ ...child, created_ms: 1798612979921 }))
  assert.equal(result.session, undefined)
  assert.match(result.warning, /原來的 agent/)
})

test('同一個 terminal 裡換了 agent 程式，舊選取也會失效', () => {
  const target = live().map[0].nodes.find(n => n.address === 't3')
  const replacement = { ...child, program: { name: 'Claude Code', agent: true }, report: { app: 'claude-code' } }
  const result = new SessionRoute().open(target, live(replacement))
  assert.equal(result.session, undefined)
  assert.match(result.warning, /原來的 agent/)
})

test('機器離線，即使地址和 agent 列表都還在也保留來源 session', () => {
  const route = new SessionRoute()
  route.open(live().map[0].nodes[1], live())
  const result = route.open(live().map[1].nodes[0], live(child, 'unavailable'))
  assert.equal(result.session.address, 't2')
  assert.match(result.warning, /連線/)
})

test('只在 agents 的舊資料中存在，不能取代實際存活的 terminal', () => {
  const target = live().map[0].nodes[1]
  const snapshot = live()
  snapshot.terminals = snapshot.terminals.filter(t => t.address !== target.address)
  snapshot.map = buildMap({ spaces, agents, terminals: snapshot.terminals })
  const result = new SessionRoute().open(target, snapshot)
  assert.equal(result.session, undefined)
  assert.match(result.warning, /結束/)
})

test('跨區進入後返回，保留目標球的原角度並選取剛才的工作', () => {
  const views = new Map([['lab/demo', { yaw: 1.2, pitch: -0.37 }]])
  const route = new SessionRoute(views)
  route.open(live().map[1].nodes[0], live())
  const { space, view } = route.back(live())
  assert.equal(space.id, 'lab/demo')
  assert.deepEqual(view, { yaw: 1.2, pitch: -0.37, selected: {
    address: 'lab/t1', space: 'lab/demo', created: 1798612978921, program: 'codex', generation: undefined,
  } })
})

test('無 pane 子任務仍為 blocked，顯示的 agent 正確即可，底層 pane 可屬於父任務', () => {
  const route = new SessionRoute()
  const target = live().map[0].nodes.find(n => n.address === 't3')
  route.open(target, live())
  const snapshot = live({ ...child, title: 'New question' })
  const result = route.check(snapshot, { agent: 't3', terminal: 't1', pane: 'pane-t1' })
  assert.equal(result.session.address, 't3')
  assert.equal(result.session.status, 'blocked')
  assert.equal(result.session.name, 'New question')
})

test('已開啟的子任務結束，即便 Herdr 自選同 tab 的另一個 agent，也要收回地圖保留角度', () => {
  const views = new Map([['demo', { yaw: -0.4, pitch: 0.2, selected: { address: 't3', created: 1798612978921 } }]])
  const route = new SessionRoute(views)
  route.open(live().map[0].nodes.find(n => n.address === 't3'), live())
  const snapshot = live({ ...child, state: 'finished' })
  const result = route.check(snapshot, { agent: 't2' })
  assert.equal(result.session, undefined)
  assert.match(result.warning, /結束/)
  assert.equal(result.space.id, 'demo')
  assert.deepEqual(result.view, { yaw: -0.4, pitch: 0.2 })
  assert.equal(route.open(result.space.nodes[0], snapshot).session.address, 't1')
})

test('目標仍存活但滿版終端機顯示另一個工作，立即返回地圖', () => {
  const route = new SessionRoute()
  route.open(live().map[0].nodes[0], live())
  const result = route.check(live(), { agent: 't1', terminal: 't2', pane: null })
  assert.equal(result.session, undefined)
  assert.equal(result.space.id, 'demo')
  assert.match(result.warning, /焦點/)
})

test('在通知或放大期間曾經消失，資料又恢復成原樣也要重新選取', () => {
  const route = new SessionRoute()
  const target = route.observe(live()).map[0].nodes.find(n => n.address === 't3')
  route.observe(live({ ...child, state: 'finished' }))
  const result = route.open(target, route.observe(live()))
  assert.equal(result.session, undefined)
  assert.match(result.warning, /重新選取/)
})

test('失聯後重新連線，即使保留舊清單也不接受失聯前的開啟要求', () => {
  const route = new SessionRoute()
  const target = route.observe(live()).map[1].nodes[0]
  route.observe(live(child, 'unavailable'))
  const result = route.open(target, route.observe(live()))
  assert.equal(result.session, undefined)
  assert.match(result.warning, /重新選取/)
})

test('滿版區塊固定在子任務，Herdr 的預設 agent 可仍是父任務', () => {
  const route = new SessionRoute()
  route.open(live().map[0].nodes.find(n => n.address === 't3'), live())
  const result = route.check(live(), { pane: null, terminal: 't3', agent: 't1' })
  assert.equal(result.session.address, 't3')
})

test('通知出現後程式或建立時間曾改變，恢復成原資料也不能開啟新工作', () => {
  for (const replacement of [
    { ...child, program: { name: 'Claude Code', agent: true }, report: { app: 'claude-code' } },
    { ...child, created_ms: child.created_ms + 1000 },
  ]) {
    const route = new SessionRoute()
    const target = route.observe(live()).map[0].nodes.find(n => n.address === 't3')
    route.observe(live(replacement))
    const result = route.open(target, route.observe(live()))
    assert.equal(result.session, undefined)
    assert.match(result.warning, /重新選取/)
  }
})

test('返回時保留原 session 的完整身分，返回前換程式則清除選取並提示', () => {
  const route = new SessionRoute()
  const before = route.observe(live())
  const target = before.map[0].nodes.find(n => n.address === 't3')
  route.open(target, before)
  const { view } = route.back(route.observe(live()))
  assert.equal(view.selected.program, 'codex')
  assert.equal(view.selected.generation, target.generation)

  route.open(target, route.observe(live()))
  const replacement = { ...child, report: { app: 'claude-code' } }
  const result = route.back(route.observe(live(replacement)))
  assert.equal(result.view.selected, undefined)
  assert.match(result.warning, /重新選取/)
})
