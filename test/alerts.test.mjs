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

test('共用終端機的同名子代理可分別暫停及查看詳情，解除後才再次提醒同一代理', () => {
  const alerts = new Alerts()
  const child = (number, status) => ({
    ...agent, kind: 'internal', address: null, host: 't7', key: 'child-' + number,
    status, number, role: 'Explore', task: '檢查',
  })
  const update = (at, first = 'blocked', second = 'blocked') => alerts.update([
    { id: 'demo', name: 'Atlas', nodes: [child(1, first), child(2, second)] },
  ], at)
  update(0, 'working', 'working')
  const one = update(100)
  assert.equal(one.action, 'viewDetails')
  assert.match(one.name, /Explore #1/)
  alerts.hold(one, { hover: true }, 1000)
  alerts.hold(one, { hover: false, focus: true }, 6000)
  assert.equal(update(7000), one)
  alerts.hold(one, { focus: false }, 7200)
  assert.equal(update(11299), one)
  const two = update(11300)
  assert.match(two.name, /Explore #2/)
  assert.equal(alerts.act(one, 'open', 11301), undefined)
  assert.equal(alerts.act(two, 'open', 11302).key, 'child-2')
  assert.equal(update(12000), undefined)
  assert.equal(update(12100, 'working'), undefined)
  assert.equal(update(12200).node.key, 'child-1')
})

test('沒有獨立 pane 的子代理可開啟 session，過期按鈕即使早於下一個計時更新也不能開任何工作', () => {
  const alerts = new Alerts()
  alerts.update(map('idle'), 0)
  const other = { ...agent, address: 'lab/t2', space: 'guide', parent: 'lab/t1', pane: null, status: 'blocked' }
  const notice = alerts.update(map('working', [other]), 1)
  assert.equal(notice.action, 'openSession')
  alerts.update(map('blocked', [other]), 2)
  assert.equal(alerts.act(notice, 'open', 5001), undefined)
  assert.equal(alerts.current.node.address, 't7')
})

test('第一次讀入追蹤檔時已需要處理的子代理不重播，Herdr 代理的提醒仍可使用', () => {
  const alerts = new Alerts()
  const pending = { ...agent, address: null, key: 'a', host: 't7', kind: 'internal', status: 'blocked' }
  alerts.update(map('working'), 0, false)
  const first = alerts.update(map('blocked', [pending]), 100, true)
  assert.equal(first.node.address, 't7')
  alerts.act(first, 'dismiss', 150)
  assert.equal(alerts.update(map('blocked', [pending]), 200, true), undefined)
  alerts.update(map('blocked', [{ ...pending, status: 'working' }]), 300, true)
  assert.equal(alerts.update(map('blocked', [pending]), 400, true).node.key, 'a')
})

test('同終端機程序重啟，兩次需要處理各自提醒，原提示的目標不會被換掉', () => {
  const alerts = new Alerts()
  const working = map('working')
  const first = map('blocked')
  const second = map('blocked')
  first[0].nodes[0].pid = 100
  second[0].nodes[0].pid = 200
  second[0].nodes[0].generation = 2
  alerts.update(working, 0)
  const old = alerts.update(first, 100)
  assert.equal(alerts.update(second, 200), old)
  assert.equal(alerts.act(old, 'open', 300).pid, 100)
  assert.equal(alerts.current?.node.pid, 200)
})

test('App 冷啟動先收到空工作區，延後載入的舊狀態不通知，新的提醒仍能辨認同名終端機', () => {
  const alerts = new Alerts()
  alerts.update([], 1000)
  const existing = map('blocked')
  existing[0].nodes[0].since = 950
  assert.equal(alerts.update(existing, 1100), undefined)
  const next = { ...agent, address: 't8', status: 'blocked', since: 1200 }
  existing[0].nodes.push(next)
  const notice = alerts.update(existing, 1210)
  assert.match(notice.name, /t8/)
})

test('Herdr 的 since 若沿用首次回報時間，已觀察到解除後重新需要處理仍會提醒', () => {
  const alerts = new Alerts()
  const old = map('blocked')
  old[0].nodes[0].since = 100
  alerts.update([], 200)
  assert.equal(alerts.update(old, 300), undefined)
  alerts.update(map('working'), 400)
  assert.equal(alerts.update(old, 500)?.node.address, 't7')
})

test('同程序已確認的新工作階段各自提醒，追蹤中斷恢復後不重播同一筆等待', () => {
  const alerts = new Alerts()
  alerts.update(map('working'), 1000)
  const blocked = (session, since) => {
    const live = map('blocked')
    Object.assign(live[0].nodes[0], { pid: 42, session, since })
    return live
  }
  const first = alerts.update(blocked('s1', 1100), 1100)
  alerts.update(blocked('s2', 1200), 1200)
  assert.equal(alerts.act(first, 'open', 1201).session, 's1')
  assert.equal(alerts.current?.node.session, 's2')
  alerts.act(alerts.current, 'dismiss', 1202)
  const pending = { ...agent, address: null, key: 'a', host: 't7', kind: 'internal', status: 'blocked', since: 1300 }
  const notice = alerts.update(map('idle', [pending]), 1300)
  alerts.act(notice, 'dismiss', 1301)
  alerts.update(map('idle'), 1400)
  assert.equal(alerts.update(map('idle', [pending]), 1500), undefined)
  alerts.update(map('idle'), 1600)
  assert.equal(alerts.update(map('idle', [{ ...pending, since: 1650 }]), 1700)?.node.key, 'a')
})

const elsewhere = (status, fields) => ({ ...agent, address: 't8', space: 'guide', status, ...fields })

test('其他工作區的代理完成時提示一次，看過或重新開始後收起，再次完成才再提示', () => {
  const alerts = new Alerts()
  alerts.update(map('idle', [elsewhere('working')]), 0)
  const notice = alerts.update(map('idle', [elsewhere('done')]), 1)
  assert.deepEqual([notice.kind, notice.space, notice.action], ['done', 'Handbook', 'openSession'])
  assert.equal(alerts.update(map('idle', [elsewhere('done')]), 5000), notice)
  assert.equal(alerts.update(map('idle', [elsewhere('done')]), 5001), undefined)
  alerts.update(map('idle', [elsewhere('working')]), 6000)
  const again = alerts.update(map('idle', [elsewhere('done')]), 6001)
  assert.equal(again.kind, 'done')
  assert.equal(alerts.update(map('idle', [elsewhere('idle')]), 6002), undefined)
})

test('開啟圖譜前就已完成、看得到的完成及子代理完成都不提示', () => {
  const alerts = new Alerts()
  const child = status => elsewhere(status, { address: null, key: 'c', kind: 'internal', number: 1 })
  const helper = status => elsewhere(status, { address: 't9', parent: 't8' })
  assert.equal(alerts.update(map('working', [elsewhere('done'), child('working'), helper('working')]), 0), undefined)
  assert.equal(alerts.update(map('done', [elsewhere('done'), child('idle'), helper('done')]), 1), undefined)
})

test('在滿版 session 裡，除了正在看的代理，同一工作區的其他代理完成也會提示', () => {
  const alerts = new Alerts()
  const update = (at, one, two) => alerts.update([
    { id: 'demo', name: 'Atlas', active: true, nodes: [{ ...agent, status: one }, elsewhere(two, { space: 'demo' })] },
  ], at, true, 't7')
  update(0, 'working', 'working')
  assert.equal(update(1, 'done', 'working'), undefined)
  assert.equal(update(2, 'done', 'done').node.address, 't8')
})

test('需要處理排在等候中的完成通知之前，不打斷正在顯示的通知', () => {
  const alerts = new Alerts()
  const update = (at, ...states) => alerts.update(map('idle', states.map((s, i) => elsewhere(s, { address: 'g' + i }))), at)
  update(0, 'working', 'working', 'working')
  const first = update(1, 'done', 'done', 'working')
  assert.equal(update(2, 'done', 'done', 'blocked'), first)
  assert.deepEqual([first, update(5001, 'done', 'done', 'blocked')].map(n => n.node.address), ['g0', 'g2'])
  assert.equal(update(10001, 'done', 'done', 'blocked').node.address, 'g1')
})
