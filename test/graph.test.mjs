import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMap } from '../mods/agent-map/graph.js'

const spaces = [
  { id: 's1', name: 'accounts', active: false },
  { id: 's2', name: 'checkout', active: true },
  { id: 'lab/s1', name: 'docs', machine: 'lab', active: false },
]

test('依 Herdr 的工作區順序顯示空球與目前位置，沒有工作區時不虛構一顆球', () => {
  assert.deepEqual(buildMap({ spaces, agents: [], terminals: [] }).map(space =>
    [space.name, space.active, space.nodes.length]), [
    ['accounts', false, 0], ['checkout', true, 0], ['docs', false, 0],
  ])
  assert.deepEqual(buildMap({ spaces: [], agents: [], terminals: [] }), [])
})

const agent = (address, fields = {}) => ({
  address, space: 's2', tab: 'tab1', pane: 'pane-' + address,
  app: 'codex', program: { name: 'Codex', agent: true }, status: 'working',
  title: 'Verify', pane_name: null, since: null, ...fields,
})
const terminal = (address, fields = {}) => ({
  address, state: 'live', status: 'working', program: { name: 'Codex', agent: true }, ...fields,
})
const checkout = (agents, terminals) => buildMap({ spaces, agents, terminals })[1].nodes

test('同名、同 tab 與不同機器同號的主 agent 各只出現一次，shell 不計入', () => {
  const list = buildMap({
    spaces,
    agents: [agent('t1'), agent('t2'), agent('lab/t1', { space: 'lab/s1', tab: 'lab/tab1' })],
    terminals: [
      terminal('t1'), terminal('t2'), terminal('lab/t1'),
      terminal('t3', { labels: { 'herdr.space': 's2' }, status: null, program: { shell: true, agent: false } }),
    ],
  })
  assert.deepEqual(list.map(s => s.nodes.map(n => [n.name, n.address, n.parent])), [
    [], [['Verify', 't1', null], ['Verify', 't2', null]], [['Verify', 'lab/t1', null]],
  ])
})

test('多層委派按完整 parent 地址連線，沒有 pane 的子任務承接上層的工作區與 tab', () => {
  const nodes = checkout([agent('t1', { pane_name: '結帳流程' }), agent('t4')], [
    terminal('t3', { name: 'Retry', parent: 'lab/t2' }),
    terminal('t4', { parent: 't1' }),
    terminal('lab/t2', { name: 'Payment', parent: 't1' }), terminal('t1'),
    terminal('t6', { parent: 't1', status: null, program: { agent: false, shell: true } }),
  ])
  assert.deepEqual(nodes.map(n => [n.address, n.parent, n.name, n.space, n.tab, n.pane]).sort(), [
    ['lab/t2', 't1', 'Payment', 's2', 'tab1', null],
    ['t1', null, '結帳流程', 's2', 'tab1', 'pane-t1'],
    ['t3', 'lab/t2', 'Retry', 's2', 'tab1', null],
    ['t4', 't1', 'Verify', 's2', 'tab1', 'pane-t4'],
  ])
})

test('只連接同一工作區的直屬父任務，失去 parent 仍有身分的節點獨立保留', () => {
  const map = buildMap({
    spaces, agents: [agent('t1'), agent('t2'), agent('t5', { space: 's1' })],
    terminals: [
      terminal('t1', { parent: 't9' }), terminal('t2', { parent: 't5' }), terminal('t5'),
      terminal('lab/t7', { parent: 'lab/t9', labels: { 'herdr.space': 's1', 'herdr.tab': 'a' }, name: 'Guide' }),
      terminal('t8', { parent: 't9' }),
    ],
  })
  assert.deepEqual(map.map(s => s.nodes.map(n => [n.address, n.parent])), [
    [['t5', null]], [['t1', null], ['t2', null]], [['lab/t7', null]],
  ])
})

test('保留真實主程式身分與可辨認的名稱，沒有標題時退回已命名 tab、工具名稱或完整地址', () => {
  const nodes = checkout([
    agent('t1', { title: '[ ! ] Build 報表' }),
    agent('t2', { title: ' ', tab_name: 'Verify schema', tab_index: 1 }),
    agent('t3', { title: '', tab_name: '3', tab_index: 3 }),
  ], [
    terminal('t1'), terminal('t2'), terminal('t3'),
    terminal('t4', { parent: 't1', program: { agent: true, name: 'Claude Code' }, template: 'QA' }),
    terminal('t5', { parent: 't1', program: null }),
  ])
  assert.deepEqual(nodes.map(n => [n.name, n.app]), [
    ['Build 報表', 'Codex'], ['Verify schema', 'Codex'], ['Codex', 'Codex'],
    ['QA', 'Claude Code'], ['t5', 'Agent'],
  ])
})

test('有 pane 的狀態沿用 Herdr，沒有 pane 則錯誤為需要處理、完成為閒置', () => {
  const now = 1_795_000_000_000
  const terms = [
    terminal('t1', { status: 'done' }),
    terminal('t2', { parent: 't1', status: 'error', status_ms: now - 480000 }),
    terminal('t3', { parent: 't1', status: 'done' }),
    terminal('t4', { parent: 't1', status: 'blocked', status_ms: null }),
  ]
  const read = status => checkout([agent('t1', { status, since: now })], terms)
  assert.deepEqual(read('done').map(n => [n.address, n.status, n.since]), [
    ['t1', 'done', now], ['t2', 'blocked', now - 480000], ['t3', 'idle', null], ['t4', 'blocked', null],
  ])
  assert.equal(read('idle')[0].status, 'idle')
  assert.equal(read('working')[0].status, 'working')
})

test('移除結束的 terminal 與退回 shell 的主程式，仍在執行的子任務不誤連其他節點', () => {
  const listed = [agent('t1'), agent('t2'), agent('t3')]
  const child = terminal('t2', { parent: 't1' })
  const first = checkout(listed, [terminal('t1'), child, terminal('t3')])
  assert.equal(first.length, 3)
  const next = checkout(listed, [
    terminal('t1', { state: 'finished' }), child,
    terminal('t3', { status: null, program: { shell: true, agent: false } }),
    terminal('t4', { parent: 't2', state: 'finished' }),
  ])
  assert.deepEqual(next.map(n => [n.address, n.parent]), [['t2', null]])
})

test('取實際回報的任務標題，保留同址重啟可辨別的建立時間', () => {
  const nodes = checkout([agent('t6', { title: 'Search indexing' })], [
    terminal('t6', { name: 'lead', created_ms: 1798612978903 }),
    terminal('t7', { name: 'helper', parent: 't6', status: 'blocked', created_ms: 1798612978921,
      report: { app: 'claude-code', kind: 'question', state: 'blocked', title: 'Verify fixtures' },
      program: { name: 'Claude Code', agent: true } }),
  ])
  assert.deepEqual(nodes.map(n => [n.name, n.created]), [
    ['Search indexing', 1798612978903], ['Verify fixtures', 1798612978921],
  ])
})

test('舊的 blocked 清單不得讓已消失的 terminal 或退回 shell 的工作留在圖上', () => {
  const listed = ['t1', 't2', 't3'].map(address => agent(address, { status: 'blocked' }))
  const nodes = checkout(listed, [
    terminal('t2', { status: 'blocked', program: { shell: true, agent: false } }),
    terminal('t3', { status: 'blocked' }),
    terminal('t4', { parent: 't3', status: 'blocked' }),
  ])
  assert.deepEqual(nodes.map(n => [n.address, n.parent, n.status]), [
    ['t3', null, 'blocked'], ['t4', 't3', 'blocked'],
  ])
})

test('terminal 已換成另一個工具，即使舊的 agent 清單還在也要標示現在的程式', () => {
  const [node] = checkout([agent('t1')], [
    terminal('t1', { program: { key: 'claude', name: 'Claude Code', agent: true } }),
  ])
  assert.deepEqual([node.app, node.program], ['Claude Code', 'claude'])
})

test('普通終端機只列入自己的工作區，手動啟動主代理和回到 shell 會更新兩份清單', () => {
  const shell = address => terminal(address, {
    labels: { 'herdr.space': 's2', 'herdr.tab': 'tab1' },
    status: null, program: { key: 'shell', name: 'zsh', shell: true, agent: false },
  })
  const read = t => {
    const map = buildMap({ spaces, agents: [agent('t1'), agent('t2')], terminals: [
      terminal('t1'), t, shell('t3'), { ...shell('t4'), state: 'finished' },
      { ...shell('t5'), labels: null }, { ...shell('lab/t3'), labels: { 'herdr.space': 's1' } },
    ] })
    return map.map(s => [s.nodes.map(n => n.address), s.shells.map(t => t.address)])
  }
  const idle = [[[], []], [['t1'], ['t2', 't3']], [[], ['lab/t3']]]
  assert.deepEqual(read(shell('t2')), idle)
  assert.deepEqual(read(terminal('t2')), [[[], []], [['t1', 't2'], ['t3']], [[], ['lab/t3']]])
  assert.deepEqual(read(shell('t2')), idle)
})
