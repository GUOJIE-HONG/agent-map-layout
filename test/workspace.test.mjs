import test from 'node:test'
import assert from 'node:assert/strict'
import * as modules from 'node:module'
import { div, host, resolve } from '../test-support/herdr.mjs'

if (modules.registerHooks) modules.registerHooks({ resolve })
else modules.register('../test-support/herdr.mjs', import.meta.url)
const { bar, position } = await import('../mods/agent-map/chrome.js')
const { WorkspaceDialog } = await import('../mods/agent-map/workspace.js')
const navigation = await import('../mods/agent-map/navigation.js')
const { startNavigation, snapshot, tapGlobe } = navigation
const { MapInput } = await import('../mods/agent-map/gestures.js')
const { viewport } = await import('../mods/agent-map/projection.js')
const cx = { notify() {}, spawn(work) { this.job = work(this) } }

function emptyBar(width) {
  host.spaces = []
  host.terminals = []
  startNavigation(cx)
  const live = snapshot()
  return bar(div(), live.map, undefined, width, undefined, [], live.tracking)
}

test('沒有工作區時在一般與窄視窗仍能新增工作區、開啟 Herdr 設定', () => {
  for (const width of [1440, 720, 480, 400]) {
    const root = emptyBar(width)
    root.button('Agent Map').click()
    assert.equal(host.command.name, 'app.settings')
    root.button('＋').click()
    assert.equal(host.overlay.kind, 'dialog')
  }
})

async function click(view, label) {
  const button = view.button(label)
  assert.ok(button, '找不到 ' + label)
  cx.job = null
  button.click({}, cx)
  await cx.job
}
const project = '/tmp/範例 project'
const newSpace = () => {
  emptyBar(720).button('＋').click()
  return new WorkspaceDialog({ ...host.overlay.props, overlay: 'dialog' })
}

test('取消資料夾選擇或選好資料夾後取消，都不產生工作區或終端機', async () => {
  for (const folder of [null, project]) {
    const dialog = newSpace()
    desktop()
    host.folder = folder
    await click(dialog.render(), '選擇專案資料夾')
    if (folder) assert.ok(dialog.render().text().includes(folder))
    await click(dialog.render(), '取消')
    assert.equal(host.overlay, null)
    assert.deepEqual(snapshot().map, [])
    assert.deepEqual(snapshot().terminals, [])
  }
})

// The desktop CLI replies with {space, tab, terminal}. A concurrent launch
// deliberately leaves another same-name terminal first in the Herdr list.
function desktop() {
  host.exec = async (command, [action, type, payload]) => {
    const args = JSON.parse(payload)
    const space = args.space ?? 'new-area'
    host.request = { command, action, type, args }
    if (type === 'space.new') host.spaces.push({ id: space, name: '範例 project', active: true, folder: args.folder })
    const key = args.argv?.[0] ?? 'shell'
    const term = {
      state: 'live', address: 't12', created_ms: 2400, status: args.argv ? 'working' : null,
      labels: { 'herdr.space': space, 'herdr.tab': 'tab7' },
      program: { key, name: key, shell: !args.argv, agent: !!args.argv },
    }
    host.terminals.push({ ...term, address: 't11', labels: { 'herdr.space': space, 'herdr.tab': 'tab6' } }, term)
    return { code: 0, stdout: JSON.stringify({ space, tab: 'tab7', terminal: 't12' }), stderr: '' }
  }
}

for (const [label, argv] of [['Codex', ['codex', '--no-daemon']], ['Claude Code', ['claude']], ['Terminal', undefined]]) {
  test('選擇專案與 ' + label + ' 後，只進入 Herdr 回傳的滿版終端機', async () => {
    const dialog = newSpace()
    host.folder = project
    desktop()
    host.command = null
    await click(dialog.render(), '選擇專案資料夾')
    await click(dialog.render(), label)
    const { command, action, type, args } = host.request
    assert.deepEqual([command, action, type, args.folder, args.argv, args.machine, args.focus],
      ['herdr-app', 'do', 'space.new', project, argv, '', false])
    assert.equal(host.overlay.layout.children[1].content.terminal, 't12')
    assert.equal(host.overlay.width, 1)
    assert.equal(host.overlay.height, 1)
    if (argv) assert.deepEqual(host.command, { name: 'agent.focus', args: { terminal: 't12' } })
    else assert.notEqual(host.command?.name, 'agent.focus')
  })
}

function workArea() {
  newSpace()
  host.spaces = [{ id: 'other', name: '同名' }, { id: 'project', name: '同名', folder: project, active: true }]
  host.terminals = [
    { state: 'live', address: 't1', labels: { 'herdr.space': 'project' }, program: { shell: true, name: 'zsh' } },
    { state: 'live', address: 't2', labels: { 'herdr.space': 'project' }, program: { shell: true, name: 'zsh' } },
    { state: 'live', address: 't3', labels: { 'herdr.space': 'other' }, program: { shell: true, name: 'zsh' } },
  ]
  const { map } = snapshot()
  return position(div(), map, map[1], { width: 720, height: 374, radius: 132, y: 153 })
}

test('球下方新增 Agent 在目前工作區內啟動另一個主代理，保留原有終端機', async () => {
  desktop()
  await click(workArea(), '＋ 新增 Agent')
  const dialog = new WorkspaceDialog({ ...host.overlay.props, overlay: 'dialog' })
  await click(dialog.render(), 'Claude Code')
  assert.equal(host.request.type, 'tab.new')
  assert.equal(host.request.args.space, 'project')
  assert.deepEqual(host.request.args.argv, ['claude'])
  assert.equal(host.overlay.layout.children[1].content.terminal, 't12')
  assert.deepEqual(snapshot().map[1].shells.map(t => t.address), ['t1', 't2'])
})

test('Terminal 顯示所在工作區數量，可按地址接回同名普通終端機', async () => {
  await click(workArea(), 'Terminal（2）')
  const dialog = new WorkspaceDialog({ ...host.overlay.props, overlay: 'dialog' })
  const view = dialog.render()
  assert.equal(view.button('zsh · t3'), undefined)
  await click(view, 'zsh · t2')
  assert.equal(host.overlay.layout.children[1].content.terminal, 't2')
})

test('Terminal 清單可新增普通終端機並直接接收輸入', async () => {
  desktop()
  await click(workArea(), 'Terminal（2）')
  const dialog = new WorkspaceDialog({ ...host.overlay.props, overlay: 'dialog' })
  await click(dialog.render(), '＋ 新增 Terminal')
  assert.deepEqual(host.request.args, { space: 'project', focus: false })
  assert.equal(host.overlay.layout.children[1].content.terminal, 't12')
})

test('等待工具確認時工作區已改變，不在任何一區啟動代理', async () => {
  desktop()
  await click(workArea(), '＋ 新增 Agent')
  const dialog = new WorkspaceDialog({ ...host.overlay.props, overlay: 'dialog' })
  const pending = click(dialog.render(), 'Codex')
  host.spaces[1].active = false
  host.spaces[0].active = true
  await pending
  assert.equal(snapshot().terminals.length, 3)
  assert.match(dialog.render().text(), /工作區已變更/)
})

test('按下前往主代理時即時複核追蹤檔，不把輪詢前已換工作階段的舊按鈕交給新工作', async t => {
  const { detailsPanel } = await import('../mods/agent-map/details.js')
  const { recordHook } = await import('../mods/agent-map/tracking.js')
  host.spaces = [{ id: 'demo', active: true }]
  const term = { address: 't1', created_ms: 100, state: 'live', foreground: { pid: 42 },
    labels: { 'herdr.space': 'demo' }, program: { key: 'codex' } }
  host.terminals = [term]
  const state = {}
  const emit = session_id => recordHook(state, 'codex', term, { hook_event_name: 'SessionStart', session_id }, 1300)
  recordHook(state, 'codex', term, { hook_event_name: 'SubagentStart', session_id: 's1', agent_id: 'a' }, 1000)
  host.read = path => path.endsWith('codex.json') ? JSON.stringify(state.codex) : null
  t.after(() => { delete host.read })
  const route = startNavigation(cx)
  host.overlay = host.warning = null
  host.live = true
  t.after(() => { delete host.live })
  const stop = route.feed.watch({ ...cx, timer: { every() { return { cancel() {} } } },
    spawn(work) { cx.job = work(this) } })
  t.after(stop)
  await cx.job
  const live = snapshot()
  const { details } = route.open(live.map[0].nodes[1], live)
  const view = detailsPanel(details, 320, 1280, 820, () => {})
  emit('s2')
  await click(view, '前往主代理 ↗')
  assert.equal(host.overlay, null)
  assert.match(host.warning, /重新選取/)
})

test('啟動命令先完成時，等 Herdr 發布資料後立即只開啟原工作區的指定終端機', async () => {
  const dialog = newSpace()
  host.folder = project
  desktop()
  const run = host.exec
  let published
  host.exec = async (...args) => {
    const result = await run(...args)
    published = host.terminals.splice(0)
    return result
  }
  cx.timer = { after() { return { cancel() {} } } }
  await click(dialog.render(), '選擇專案資料夾')
  await click(dialog.render(), 'Codex')
  assert.ok(dialog.render().text().includes('正在啟動'))
  host.terminals.push(...published)
  dialog.render(cx)
  assert.equal(host.overlay.layout?.children[1].content.terminal, 't12')
})

test('新代理的 SessionStart 比畫面早到時，關閉對話框後仍直接進入該終端機', async t => {
  const { recordHook } = await import('../mods/agent-map/tracking.js')
  const dialog = newSpace()
  host.folder = project
  desktop()
  const run = host.exec
  host.exec = async (...args) => {
    const result = await run(...args)
    const term = host.terminals.find(t => t.address === 't12')
    term.foreground = { pid: 42 }
    const state = {}
    recordHook(state, 'claude', term, { hook_event_name: 'SessionStart', session_id: 's1' }, 2500)
    navigation.route.feed.state = state
    return result
  }
  await click(dialog.render(), '選擇專案資料夾')
  // Herdr drops tasks started by a mod copy once its overlay closes.
  const { spawn } = cx
  t.after(() => { cx.spawn = spawn })
  const button = dialog.render().button('Claude Code')
  cx.spawn = work => {
    cx.spawn = () => {}
    cx.job = work(cx)
  }
  button.click({}, cx)
  await cx.job
  assert.equal(snapshot().map[0].nodes.find(n => n.address === 't12').session, 's1')
  assert.equal(host.overlay?.layout?.children[1].content.terminal, 't12')
})

const frame = viewport(1280, 800)
const center = { x: frame.x, y: frame.y }

// Drive the same press and release that the native mouse events send.
function tap(from, to = from, points) {
  const controls = new MapInput()
  controls.update(snapshot().map, frame)
  controls.press(from, points)
  const { drag, current } = controls
  controls.release(to)
  tapGlobe(drag, current.id)
}

function topBar() {
  const live = snapshot()
  return bar(div(), live.map, live.map.find(s => s.active), 1440, undefined, [], live.tracking, navigation.route.closing)
}

test('點一下球體，頂列的＋變成−，再點一次或點球外就恢復', () => {
  workArea()
  assert.equal(topBar().button('−'), undefined)
  for (const away of [center, { x: 5, y: 5 }]) {
    tap(center)
    assert.ok(topBar().button('−'))
    assert.equal(topBar().button('＋'), undefined)
    assert.equal(host.command.name, 'agent-map.refresh')
    tap(away)
    assert.ok(topBar().button('＋'))
    assert.equal(topBar().button('−'), undefined)
  }
})

test('拖曳旋轉或點選節點不會變成−，換到別的工作區時顯示＋', () => {
  workArea()
  tap(center, { x: center.x + 60, y: center.y })
  assert.ok(topBar().button('＋'))
  tap(center, center, [{ ...center, r: 20, node: { address: 't1' } }])
  assert.ok(topBar().button('＋'))
  tap(center)
  host.spaces[1].active = false
  host.spaces[0].active = true
  assert.ok(topBar().button('＋'))
})

function closeDialog() {
  workArea()
  host.terminals.push({ state: 'live', address: 't4', created_ms: 2400, status: 'working',
    labels: { 'herdr.space': 'project' }, program: { key: 'codex', name: 'Codex', agent: true } })
  tap(center)
  topBar().button('−').click()
  host.command = null
  return new WorkspaceDialog({ ...host.overlay.props, overlay: 'dialog' })
}

test('關閉工作區前列出會結束的工作，確認後只關閉按下時的工作區', async () => {
  const dialog = closeDialog()
  assert.match(dialog.render().text(), /同名.*1 個 agent（1 個執行中）.*2 個 Terminal/)
  assert.equal(host.command, null)
  host.spaces[1].active = false
  host.spaces[0].active = true
  await click(dialog.render(), '關閉工作區')
  assert.deepEqual(host.command, { name: 'space.close', args: { id: 'project', confirmed: true } })
  assert.equal(host.overlay, null)
})

test('取消關閉或工作區已不存在時，不關閉任何工作區', async () => {
  await click(closeDialog().render(), '取消')
  assert.equal(host.command, null)
  const dialog = closeDialog()
  const view = dialog.render()
  host.spaces.pop()
  await click(view, '關閉工作區')
  assert.equal(host.command, null)
  assert.match(dialog.render().text(), /工作區已不存在/)
  assert.equal(dialog.render().button('關閉工作區'), undefined)
})
