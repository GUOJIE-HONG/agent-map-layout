import test from 'node:test'
import assert from 'node:assert/strict'
import { UsageFeed } from '../mods/agent-map/usage-feed.js'
import { usageDetails } from '../mods/agent-map/usage.js'

const start = Date.UTC(2026, 11, 30)
const cache = '/demo/Library/Caches/herdr-sessions/usage.json'
const helper = '/demo/app/mods/dbz-status/usage.py'

function sample(at, used) {
  const account = { agent: 'codex', name: 'demo', checked: at, windows: [{ label: '5h', used }] }
  return JSON.stringify({ at, accounts: [account] })
}

// This host has no access to a real filesystem or process. Like dbz-status,
// its helper writes the same batch to the cache and stdout.
function example() {
  const files = new Map([[cache, sample(start, 80)], [helper, '# example']])
  const host = {
    now: start,
    home: () => '/demo',
    appHome: () => '/demo/app',
    window: () => ({ platform: 'macos', visible: true }),
    shared: key => key === 'layout' ? 'agent-map' : null,
    checking: () => false,
    readTextFile: async path => files.get(path) ?? null,
    async exec(command, args, options) {
      assert.equal(command, '/usr/bin/python3')
      assert.deepEqual(args, ['-X', 'utf8', helper])
      assert.deepEqual(options, { timeout: 120000 })
      const stdout = sample(host.now, 81)
      files.set(cache, stdout)
      return { code: 0, stdout, stderr: '' }
    },
  }
  const feed = new UsageFeed(host, () => host.now)
  return { feed, host, files, details: () => usageDetails(feed.rows[0]) }
}

test('沿用現有快取，滿五分鐘才由已安裝的用量程式更新剩餘額度', async () => {
  const { feed, host, details } = example()
  host.now += 299999
  await feed.refresh()
  assert.equal(details(), 'Codex · demo\n5h 剩餘 20%')
  host.now++
  await feed.refresh()
  assert.equal(details(), 'Codex · demo\n5h 剩餘 19%')
})

test('未安裝用量程式的 macOS 與其他平台只讀原本的本機快取', async () => {
  for (const [platform, path] of [
    ['macos', cache], ['windows', '/demo/AppData/Local/herdr-sessions/usage.json'],
    ['linux', '/demo/herdr-sessions/usage.json'],
  ]) {
    const { feed, host, files, details } = example()
    host.window = () => ({ platform, visible: true })
    host.now += 5 * 60000
    files.delete(cache)
    if (platform === 'macos') files.delete(helper)
    files.set(path, sample(start, 0))
    await feed.refresh()
    assert.equal(details(), 'Codex · demo\n5h 剩餘 100%')
  }
})

test('檢查、切離 Agent Map 或視窗不可見時不查詢用量', async () => {
  for (const inactive of [
    { checking: () => true },
    { shared: () => 'other' },
    { window: () => ({ platform: 'macos', visible: false }) },
  ]) {
    const { host, feed, files } = example()
    host.now += 5 * 60000
    Object.assign(host, inactive)
    await feed.refresh()
    assert.equal(files.get(cache), sample(start, 80))
    if (host.checking() || host.shared('layout') === 'other') assert.deepEqual(feed.rows, [])
  }
})

test('更新失敗立即標示上次餘額已過期，重讀舊快取不會清掉過期提示，五分鐘後可恢復', async () => {
  for (const failure of [
    async () => ({ code: 1, stdout: '', stderr: 'private' }),
    async () => ({ code: 0, stdout: '{"accounts":[', stderr: '' }),
    async () => { throw new Error('private') },
  ]) {
    const { feed, host, details } = example()
    host.now += 5 * 60000
    const recover = host.exec
    host.exec = failure
    await feed.refresh()
    const stale = 'Codex · demo · 上次讀值已過期\n5h 剩餘 20%'
    assert.equal(details(), stale)
    host.exec = recover
    host.now += 60000
    await feed.refresh()
    assert.equal(details(), stale)
    host.now += 4 * 60000
    await feed.refresh()
    assert.equal(details(), 'Codex · demo\n5h 剩餘 19%')
  }
})

test('沒有快取時可取得第一筆資料，之後快取讀不到也保留過期的上次餘額', async () => {
  const { feed, host, files, details } = example()
  files.delete(cache)
  await feed.refresh()
  assert.equal(details(), 'Codex · demo\n5h 剩餘 19%')
  host.now += 60000
  host.readTextFile = async () => { throw new Error('private') }
  await feed.refresh()
  assert.equal(details(), 'Codex · demo · 上次讀值已過期\n5h 剩餘 19%')
})

test('快取寫到一半只顯示過期的上次讀值，沒有舊資料時不虛構帳號', async () => {
  const { feed, host, files, details } = example()
  host.window = () => ({ platform: 'macos', visible: false })
  files.set(cache, '{"accounts":[')
  await feed.refresh()
  assert.deepEqual(feed.rows, [])
  files.set(cache, sample(start, 60))
  await feed.refresh()
  for (const text of [null, '{"accounts":[', '{"accounts":false}']) {
    files.set(cache, text)
    await feed.refresh()
    assert.equal(details(), 'Codex · demo · 上次讀值已過期\n5h 剩餘 40%')
  }
  files.set(cache, '{"accounts":[]}')
  await feed.refresh()
  assert.deepEqual(feed.rows, [])
})

test('並行載入頂列只啟動一次外部查詢，切回圖譜時共用同一筆結果', async () => {
  const { feed, host, details } = example()
  host.now += 5 * 60000
  const run = host.exec
  let requests = 0
  host.exec = (...args) => {
    requests++
    return run(...args)
  }
  await Promise.all([feed.refresh(), feed.refresh()])
  host.now += 60000
  await feed.refresh()
  assert.equal(requests, 1)
  assert.equal(details(), 'Codex · demo\n5h 剩餘 19%')
})

test('讀檔期間切換到別的 layout 就不再啟動 helper', async () => {
  const { host, feed, files } = example()
  host.now += 5 * 60000
  host.readTextFile = async path => {
    host.shared = () => 'other'
    return files.get(path)
  }
  await feed.refresh()
  assert.equal(files.get(cache), sample(start, 80))
})

test('等待 helper 時就可看快取，常駐頂列與目前的 session 都收到更新', async () => {
  const { host, feed, details } = example()
  host.now += 5 * 60000
  const pending = Promise.withResolvers()
  const request = host.exec
  host.exec = async (...args) => {
    await pending.promise
    return request(...args)
  }
  function header(overlay) {
    const cx = {
      notify: () => { cx.text = details() },
      timer: { after() {} },
      spawn: task => { cx.task = task(cx) },
    }
    cx.close = feed.watch(cx, overlay)
    return cx
  }
  const map = header()
  const old = header('session-1')
  old.close()
  const current = header('session-2')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(map.text, 'Codex · demo\n5h 剩餘 20%')
  assert.equal(current.text, map.text)
  pending.resolve()
  await map.task
  assert.equal(map.text, 'Codex · demo\n5h 剩餘 19%')
  assert.equal(current.text, map.text)
  assert.equal(old.text, undefined)
  current.close()
  map.close()
})

test('排程沿用既有快取的起點，不把剩下半分鐘延至下一整分鐘', async () => {
  const { host, feed, details } = example()
  host.now += 270000
  let timer
  const cx = {
    notify() {},
    timer: { after: (delay, run) => { timer = { at: host.now + delay, run } } },
    spawn: task => { cx.task = task(cx) },
  }
  const close = feed.watch(cx)
  await cx.task
  while (timer.at <= start + 300000) {
    host.now = timer.at
    timer.run(cx)
    await cx.task
  }
  assert.equal(details(), 'Codex · demo\n5h 剩餘 19%')
  close()
})

test('只有一個帳號更新失敗時保留該帳號的舊值，其他帳號正常更新', async () => {
  const { feed, host, files } = example()
  host.now += 5 * 60000
  host.exec = async () => {
    const stdout = JSON.stringify({ at: host.now, accounts: [
      { agent: 'codex', name: 'demo', stale: true, windows: [] },
      { agent: 'claude', name: 'demo', checked: host.now, windows: [{ label: 'weekly', used: 8 }] },
    ] })
    files.set(cache, stdout)
    return { code: 0, stdout, stderr: '' }
  }
  await feed.refresh()
  host.now += 60000
  await feed.refresh()
  assert.deepEqual(feed.rows.map(usageDetails), [
    'Codex · demo · 上次讀值已過期\n5h 剩餘 20%',
    'Claude · demo\n週 剩餘 92%',
  ])
})

test('離開再進入 layout 不會等先前的讀取，過時的結果也不會覆蓋新資料', async () => {
  const { host, feed, files, details } = example()
  const pending = Promise.withResolvers()
  const read = host.readTextFile
  host.readTextFile = () => pending.promise
  const cx = { notify() {}, timer: { after() {} }, spawn: task => { cx.task = task(cx) } }
  const close = feed.watch(cx)
  const prior = cx.task
  close()
  host.readTextFile = read
  files.set(cache, sample(start, 35))
  const closeNew = feed.watch(cx)
  await cx.task
  assert.equal(details(), 'Codex · demo\n5h 剩餘 65%')
  pending.resolve(sample(start, 80))
  await prior
  assert.equal(details(), 'Codex · demo\n5h 剩餘 65%')
  closeNew()
})

test('視窗隱藏期間暫停週期性讀檔，顯示後恢復', async () => {
  const { host, feed, files, details } = example()
  let tick
  const cx = {
    notify() {},
    timer: { after: (_, run) => { tick = run } },
    spawn: task => { cx.task = task(cx) },
  }
  const close = feed.watch(cx)
  await cx.task
  files.set(cache, sample(start, 25))
  host.window = () => ({ platform: 'macos', visible: false })
  tick(cx)
  await cx.task
  assert.equal(details(), 'Codex · demo\n5h 剩餘 20%')
  host.window = () => ({ platform: 'macos', visible: true })
  tick(cx)
  await cx.task
  assert.equal(details(), 'Codex · demo\n5h 剩餘 75%')
  close()
})

test('重開頂列不沿用舊帳號或失敗標記，五分鐘內不重複啟動查詢', async () => {
  const { host, feed, files, details } = example()
  const cx = { notify() {}, timer: { after() {} }, spawn: task => { cx.task = task(cx) } }
  host.now += 5 * 60000
  const recover = host.exec
  host.exec = async () => ({ code: 1, stdout: '', stderr: 'private' })
  const close = feed.watch(cx)
  await cx.task
  assert.equal(details(), 'Codex · demo · 上次讀值已過期\n5h 剩餘 20%')
  close()
  assert.deepEqual(feed.rows, [])
  host.exec = recover
  files.set(cache, sample(start, 35))
  const closeNew = feed.watch(cx)
  await cx.task
  assert.equal(details(), 'Codex · demo\n5h 剩餘 65%')
  closeNew()
})

test('冷啟動時 layout 還沒就緒，隨即最小化也能補讀既有快取，無須重進圖譜', async () => {
  const { host, feed, details, files } = example()
  host.now += 5 * 60000
  host.shared = () => null
  let timer
  const cx = {
    notify() {},
    timer: { after: (delay, run) => { timer = { delay, run } } },
    spawn: task => { cx.task = task(cx) },
  }
  const close = feed.watch(cx)
  await cx.task
  assert.deepEqual(feed.rows, [])
  host.shared = () => 'agent-map'
  host.window = () => ({ platform: 'macos', visible: false })
  assert.ok(timer.delay < 60000)
  timer.run(cx)
  await cx.task
  assert.equal(details(), 'Codex · demo\n5h 剩餘 20%')
  assert.equal(files.get(cache), sample(start, 80))
  close()
})

test('冷啟動尚未取得平台時不猜測快取路徑，補讀前若已切走也不讀取任何檔案', async () => {
  const { host, feed } = example()
  const reads = []
  host.window = () => null
  host.readTextFile = async path => { reads.push(path); return null }
  let retry
  const cx = {
    notify() {},
    timer: { after: (_, run) => { retry = run } },
    spawn: task => { cx.task = task(cx) },
  }
  const close = feed.watch(cx)
  await cx.task
  host.window = () => ({ platform: 'macos', visible: true })
  host.shared = () => 'terminals'
  retry(cx)
  await cx.task
  assert.deepEqual(reads, [])
  close()
})
