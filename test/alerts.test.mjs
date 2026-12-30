import test from 'node:test'
import assert from 'node:assert/strict'
import { Alerts } from '../mods/agent-map/alerts.js'

const agent = { address: 't7', space: 'demo', name: '檢查', created: 42, generation: 1, program: 'codex', status: 'working' }
const map = (status, other = []) => [
  { id: 'demo', name: 'Atlas', active: true, nodes: [{ ...agent, status }] },
  { id: 'guide', name: 'Handbook', nodes: other },
]

test('只在任務進入需要處理時顯示工作區和任務，已存在的狀態不重播', () => {
  const alerts = new Alerts()
  for (const status of ['blocked', 'working', 'done', 'idle']) {
    assert.equal(alerts.update(map(status), 0), undefined)
  }
  const notice = alerts.update(map('blocked'), 1)
  assert.equal(notice.space, 'Atlas')
  assert.deepEqual(notice.node, { ...agent, status: 'blocked' })
})

test('持續回報不延長五秒期限，逾時後必須解除再發生才會再提示', () => {
  const alerts = new Alerts()
  alerts.update(map('working'), 0)
  const first = alerts.update(map('blocked'), 200)
  assert.equal(alerts.update(map('blocked'), 5199), first)
  assert.equal(alerts.update(map('blocked'), 5200), undefined)
  assert.equal(alerts.update(map('blocked'), 6000), undefined)
  alerts.update(map('idle'), 6100)
  assert.equal(alerts.update(map('blocked'), 6200).node.address, 't7')
})

test('關閉只收起提示，節點仍需要處理，舊通知不會重新開啟', () => {
  const alerts = new Alerts()
  alerts.update(map('idle'), 0)
  const live = map('blocked')
  const notice = alerts.update(live, 1)
  assert.equal(alerts.act(notice, 'dismiss', 100), undefined)
  assert.equal(live[0].nodes[0].status, 'blocked')
  assert.equal(alerts.update(live, 101), undefined)
  assert.equal(alerts.act(notice, 'open', 102), undefined)
})

test('只有按下開啟才交出通知原始子任務，失效時仍保留原身分供開啟前核對', () => {
  const alerts = new Alerts()
  const child = { ...agent, address: 'lab/t7', space: 'guide', parent: 'lab/t6', pane: null, status: 'blocked' }
  alerts.update(map('working'), 0)
  const notice = alerts.update(map('working', [child]), 1)
  assert.equal(notice.space, 'Handbook')
  alerts.update(map('working'), 2)
  assert.deepEqual(alerts.act(notice, 'open', 3), child)
  assert.equal(alerts.update(map('working'), 4), undefined)
})

test('游標與鍵盤焦點都離開才繼續倒數，暫停不會重置剩餘時間', () => {
  const alerts = new Alerts()
  const live = map('blocked')
  alerts.update(map('idle'), 0)
  const notice = alerts.update(live, 1000)
  alerts.hold(notice, { hover: true }, 2000)
  alerts.hold(notice, { focus: true }, 3000)
  alerts.hold(notice, { hover: false }, 4000)
  assert.equal(alerts.update(live, 10000), notice)
  alerts.hold(notice, { focus: false }, 15000)
  assert.equal(alerts.update(live, 18999), notice)
  assert.equal(alerts.update(live, 19000), undefined)
})

test('跨工作區同名任務依序各提示五秒，舊按鈕不可誤開下一個任務', () => {
  const alerts = new Alerts()
  const other = { ...agent, address: 'lab/t7', space: 'guide', status: 'blocked' }
  const live = map('blocked', [other])
  alerts.update(map('idle'), 0)
  const first = alerts.update(live, 1)
  assert.equal(first.space, 'Atlas')
  const second = alerts.update(live, 5001)
  assert.equal(second.space, 'Handbook')
  assert.equal(alerts.act(first, 'open', 5002), undefined)
  assert.equal(alerts.update(live, 10000), second)
  assert.equal(alerts.update(live, 10001), undefined)
})

test('解除後立即收起過時的提示，跳過已在等待時完成的工作', () => {
  const alerts = new Alerts()
  const other = { ...agent, address: 'lab/t7', space: 'guide' }
  alerts.update(map('working'), 0)
  const first = alerts.update(map('blocked', [{ ...other, status: 'blocked' }]), 1)
  assert.equal(alerts.update(map('blocked', [{ ...other, status: 'done' }]), 2), first)
  assert.equal(alerts.update(map('working', [other]), 3), undefined)
  assert.equal(alerts.update(map('blocked', [other]), 4).space, 'Atlas')
})

test('同一地址的新 session 可另行提示，不以新身分取代舊通知的開啟目標', () => {
  const alerts = new Alerts()
  alerts.update(map('working'), 0)
  const first = alerts.update(map('blocked'), 1)
  const replacement = map('blocked')
  replacement[0].nodes[0].created = 99
  assert.equal(alerts.update(replacement, 2), first)
  assert.equal(alerts.act(first, 'open', 3).created, 42)
  assert.equal(alerts.update(replacement, 4).node.created, 99)
})
