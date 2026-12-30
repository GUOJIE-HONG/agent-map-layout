import test from 'node:test'
import assert from 'node:assert/strict'
import * as modules from 'node:module'
import { div, host, resolve } from '../test-support/herdr.mjs'

if (modules.registerHooks) modules.registerHooks({ resolve })
else modules.register('../test-support/herdr.mjs', import.meta.url)
const { bar, position } = await import('../mods/agent-map/chrome.js')
const { WorkspaceDialog } = await import('../mods/agent-map/workspace.js')
const { startNavigation, snapshot } = await import('../mods/agent-map/navigation.js')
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
