import test from 'node:test'
import assert from 'node:assert/strict'
import * as modules from 'node:module'
import { host, resolve } from '../test-support/herdr.mjs'

if (modules.registerHooks) modules.registerHooks({ resolve })
else modules.register('../test-support/herdr.mjs', import.meta.url)
const { Rain } = await import('../mods/agent-map/rain.js')

const wide = { width: 1280, height: 744 }

function start() {
  host.visible = true
  const rain = new Rain()
  let pending
  const cx = {
    notify() {},
    timer: { after: (ms, step) => (pending = { ms, step, cancel() { pending = null } }) },
  }
  const paint = (frame = wide, still = false) => rain.layers(frame, still, cx)
  const tick = () => {
    const { step } = pending
    pending = null
    step(cx)
  }
  paint()
  tick()
  paint()
  return { rain, paint, tick, waiting: () => pending }
}

test('數位雨落完一輪後重新開始，期間重繪不會中斷', () => {
  const { rain, paint, tick } = start()
  assert.equal(rain.phase, 'fall')
  const { cycle } = rain
  paint()
  assert.deepEqual([rain.phase, rain.cycle], ['fall', cycle])
  tick()
  paint()
  assert.deepEqual([rain.phase, rain.cycle], ['mount', cycle + 1])
})

test('拖曳球體時連續重繪，不會延後下一輪數位雨落下', () => {
  const { rain, paint, tick, waiting } = start()
  tick()
  paint()
  const timer = waiting()
  assert.equal(rain.phase, 'mount')
  for (let i = 0; i < 5; i++) paint()
  assert.equal(waiting(), timer)
  tick()
  paint()
  assert.equal(rain.phase, 'fall')
})

test('從 session 返回或詳情面板改變寬度時，數位雨重新落下', () => {
  const { rain, paint, tick } = start()
  rain.stop()
  paint()
  assert.equal(rain.phase, 'mount')
  tick()
  paint()
  assert.equal(rain.phase, 'fall')
  paint({ ...wide, width: 960 })
  assert.equal(rain.phase, 'mount')
})

test('降低動態效果或視窗看不見時，數位雨停止且不留計時器', () => {
  const { rain, paint, waiting } = start()
  paint(wide, true)
  assert.deepEqual([rain.phase, waiting()], [null, null])
  paint()
  assert.equal(rain.phase, 'mount')
  host.visible = false
  paint()
  assert.deepEqual([rain.phase, waiting()], [null, null])
})
