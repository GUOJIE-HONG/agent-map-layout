import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import * as modules from 'node:module'
import { resolve } from '../test-support/herdr.mjs'
import { replayTracking } from '../test-support/replay.mjs'

if (modules.registerHooks) modules.registerHooks({ resolve })
else modules.register('../test-support/herdr.mjs', import.meta.url)
const { languages, setLanguage, t } = await import('../mods/agent-map/text.js')
const { Alerts } = await import('../mods/agent-map/alerts.js')
const { SessionRoute } = await import('../mods/agent-map/session.js')
const { usageBatch, usageDetails } = await import('../mods/agent-map/usage.js')
const { detailsPanel } = await import('../mods/agent-map/details.js')

const han = /[\u3000-\u303f\u3400-\u9fff]/
const mod = new URL('../mods/agent-map/', import.meta.url)
const source = file => readFileSync(new URL(file, mod), 'utf8')
const layout = JSON.parse(readFileSync(new URL('../layouts/agent-map.json', import.meta.url), 'utf8'))

test.afterEach(() => setLanguage('zh-TW'))

test('兩種語言的文字項目一致，英文不夾帶中文，選單只列出已有的語言', () => {
  const { 'zh-TW': chinese, en } = languages
  assert.deepEqual(Object.keys(en).sort(), Object.keys(chinese).sort())
  for (const [key, entry] of Object.entries(en)) {
    assert.equal(typeof entry, typeof chinese[key], key)
    assert.doesNotMatch(typeof entry === 'function' ? entry(1, 1, 2) : String(entry), han, key)
  }
  const { choices, default: initial } = layout.options.language
  assert.deepEqual(choices.map(c => c.value).sort(), Object.keys(languages).sort())
  assert.equal(initial, 'en')
})

test('畫面模組不寫死中文，用到的文字項目都存在', () => {
  for (const file of readdirSync(mod).filter(f => f.endsWith('.js') && f !== 'text.js')) {
    const code = source(file)
    assert.doesNotMatch(code, han, file)
    for (const [, key] of code.matchAll(/\bt\('([^']+)'[,)]/g)) assert.ok(key in languages.en, file + ' ' + key)
  }
})

test('舊版 layout 沒有語言選項時沿用中文', () => {
  setLanguage('en')
  assert.equal(t('cancel'), 'Cancel')
  setLanguage(undefined)
  assert.equal(t('cancel'), '取消')
})

test('切換語言時，排隊中的通知、已結束的詳情和已過期的額度一起改變', () => {
  const alerts = new Alerts()
  const node = { key: 'a', kind: 'internal', number: 2, space: 'demo', status: 'working' }
  const map = status => [{ id: 'demo', name: 'Atlas', nodes: [{ ...node, status }] }]
  alerts.update(map('working'), 0)
  const notice = alerts.update(map('blocked'), 1)
  assert.equal(notice.name, '子代理 #2')

  const host = { address: 't1', created_ms: 100, state: 'live', foreground: { pid: 42 },
    labels: { 'herdr.space': 'demo' }, program: { key: 'codex', name: 'Codex' } }
  const feed = replayTracking([{ id: 'demo', active: true }], [host])
  const route = new SessionRoute()
  const read = now => route.observe({ ...feed.snapshot(now), machines: [{ name: null, layout: 'ready' }] })
  const emit = (at, event) => feed.emit(host, at, { session_id: 's', agent_id: 'a', ...event })
  emit(1000, { hook_event_name: 'SubagentStart' })
  const live = read(1100)
  route.open(live.map[0].nodes.find(n => n.id === 'a'), live)
  emit(2000, { hook_event_name: 'SubagentStop' })
  read(9000)
  assert.ok(route.details.ended)
  const panel = () => detailsPanel(route.details, 320, 1280, 820, () => {}).text()
  assert.match(panel(), /子代理 #1.*狀態已結束/)

  const text = JSON.stringify({ accounts: [
    { agent: 'codex', name: 'codex', checked: 1, stale: true, windows: [{ label: 'weekly', used: 75 }] },
  ] })
  const [row] = usageBatch(text, 1000).rows
  assert.equal(usageDetails(row), 'Codex · 上次讀值已過期\n週 剩餘 25%')

  setLanguage('en')
  assert.equal(notice.name, 'Subagent #2')
  assert.match(panel(), /Subagent #1.*StatusEnded/)
  assert.doesNotMatch(panel(), han)
  assert.equal(usageDetails(row), 'Codex · last reading is stale\nwk 25% left')
})
