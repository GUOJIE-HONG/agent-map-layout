import test from 'node:test'
import assert from 'node:assert/strict'
import { usageDetails, usageRows } from '../mods/agent-map/usage.js'

const now = new Date(2026, 11, 30, 11, 0).getTime()
const reset = new Date(2026, 11, 31, 8, 3).getTime()
const codex = { agent: 'codex', name: 'codex', checked: now }
const cache = (...accounts) => JSON.stringify({ at: now, accounts })

test('兩個週期分別顯示餘額和本地重置時間，20% 正常，19% 提醒', () => {
  const rows = usageRows(cache({ ...codex, windows: [
    { label: '5h', used: 80, resets: reset },
    { label: 'weekly', used: 81 },
  ] }), now)
  assert.deepEqual(rows, [{ name: 'Codex', status: '', windows: [
    { label: '5h', remaining: 20, low: false, reset: '12/31 08:03' },
    { label: '週', remaining: 19, low: true, reset: '' },
  ] }])
})

test('每個帳號只顯示來源提供的週期，用盡保留 0%，不帶入帳號私密欄位', () => {
  const rows = usageRows(cache(
    { ...codex, windows: [{ label: '5h', used: 100 }] },
    { ...codex, name: 'demo', windows: [{ label: '30d', used: 0 }], email: 'private', error: 'private' },
    { agent: 'claude', name: 'demo', checked: now, windows: [{ label: 'weekly', used: 17 }] },
    { agent: 'other', name: 'other', windows: [] },
  ), now)
  assert.deepEqual(rows, [
    { name: 'Codex', status: '', windows: [{ label: '5h', remaining: 0, low: true, reset: '' }] },
    { name: 'Codex · demo', status: '', windows: [{ label: '30d', remaining: 100, low: false, reset: '' }] },
    { name: 'Claude · demo', status: '', windows: [{ label: '週', remaining: 83, low: false, reset: '' }] },
  ])
})

test('週期缺少可靠用量就標成無資料，保留其他可用週期，不猜測重置時間', () => {
  for (const used of [null, undefined, false, '100', -1, 110]) {
    const rows = usageRows(cache({ ...codex, windows: [
      { label: '5h', used, resets: reset },
      { label: 'weekly', used: 25, resets: 'unknown' },
    ] }), now)
    assert.deepEqual(rows[0].windows, [
      { label: '5h', remaining: null, low: false, reset: '12/31 08:03' },
      { label: '週', remaining: 75, low: false, reset: '' },
    ])
  }
})

test('需登入優先於過期舊值，空帳號明示無資料', () => {
  const rows = usageRows(cache(
    { ...codex, login_needed: true, stale: true, windows: [{ label: 'weekly', used: 90 }] },
    { agent: 'claude', name: 'claude', stale: true },
  ), now)
  assert.deepEqual(rows, [
    { name: 'Codex', status: '需登入', windows: [] },
    { name: 'Claude', status: '無資料', windows: [] },
  ])
})

test('批次嘗試時間不能掩蓋過期，仍可查上次餘額與已過的重置時間', () => {
  const old = now - 11 * 60000
  const windows = [{ label: 'weekly', used: 41, resets: reset }]
  for (const account of [
    { ...codex, windows, checked: old },
    { ...codex, windows, checked: undefined },
    { ...codex, windows, stale: true },
    { ...codex, windows: [{ ...windows[0], resets: old }] },
  ]) {
    const [row] = usageRows(cache(account), now)
    assert.equal(row.status, '已過期')
    assert.equal(row.windows[0].remaining, 59)
  }
  assert.equal(usageRows(cache({ ...codex, windows, checked: now - 6 * 60000 }), now)[0].status, '')
})

test('可讀含 BOM 的快取，讀取失敗只保留過期的顯示內容，成功讀到空清單則清除', () => {
  const latest = usageRows('\uFEFF' + cache({ ...codex, windows: [{ label: 'weekly', used: 60 }] }), now)
  for (const text of [null, '{"accounts":[', '{"accounts":false}']) {
    assert.deepEqual(usageRows(text, now), [])
    assert.deepEqual(usageRows(text, now, latest), [{
      name: 'Codex', status: '已過期', windows: [{ label: '週', remaining: 40, low: false, reset: '' }],
    }])
  }
  assert.deepEqual(usageRows(cache(), now, latest), [])
})

test('損壞的列與週期不阻塞其他資料，沒有週期名稱時用實際分鐘數', () => {
  const rows = usageRows(cache(null, { ...codex, name: {} }, { ...codex, windows: [
    null, { label: {}, used: 75, minutes: 300 }, { label: 'monthly', used: 0 },
  ] }), now)
  assert.deepEqual(rows, [{ name: 'Codex', status: '', windows: [
    { label: '5h', remaining: 25, low: false, reset: '' },
    { label: '月', remaining: 100, low: false, reset: '' },
  ] }])
})

test('滑鼠停在帳號時可查上次讀值、重置時間與缺少用量的週期', () => {
  const [account] = usageRows(cache({ ...codex, stale: true, windows: [
    { label: 'weekly', used: 75, resets: reset },
    { label: '5h', used: null },
  ] }), now)
  assert.equal(usageDetails(account), 'Codex · 上次讀值已過期\n週 剩餘 25% · 12/31 08:03 重置\n5h 無資料')
})

test('用量有小數時保留低量邊界，不把尚有餘額的週期顯示成 0%', () => {
  const [row] = usageRows(cache({ ...codex, windows: [
    { label: '5h', used: 80.1 },
    { label: 'weekly', used: 99.99 },
  ] }), now)
  assert.equal(usageDetails(row), 'Codex\n5h 剩餘 19.9%\n週 剩餘 <1%')
  assert.ok(row.windows.every(window => window.low))
})
