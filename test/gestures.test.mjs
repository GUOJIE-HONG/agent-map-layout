import test from 'node:test'
import assert from 'node:assert/strict'
import { MapInput } from '../mods/agent-map/gestures.js'
import { viewport, arrange, project, projectSurface } from '../mods/agent-map/projection.js'

const frame = viewport(1280, 800)
function input(initial = 0) {
  const map = ['accounts', 'checkout', 'docs'].map((id, i) => ({ id, active: i === initial, nodes: [] }))
  const controls = new MapInput()
  controls.update(map, frame)
  return controls
}

// The prototype recorded browser deltas. GPUI reports the displacement of
// the content in pixels, so moving it left reveals the space on the right.
function replay(name, trace, initial, expected, prepare) {
  test('原型重播 · ' + name, () => {
    const controls = input(initial)
    prepare?.(controls)
    const moves = []
    for (const [time, dx, dy = 0, modifiers = {}] of trace) {
      const before = controls.current
      controls.wheel({ delta: { x: -dx, y: -dy }, touch_phase: 'moved', modifiers }, time)
      if (before !== controls.current) moves.push(controls.map.indexOf(controls.current))
    }
    assert.deepEqual(moves, expected)
  })
}

replay('early-second', [[0, 95], [160, 105]], 0, [1, 2])

const at = (t, values, k = 1) => values.map((v, i) => [t + i * 12, v * k])
replay('pinch', [[0, 90, 0, { control: true }]], 0, [])
replay('short', at(0, [5, 7, 9, 6]), 1, [])
replay('micro-deltas', at(0, Array(45).fill(2)), 0, [1])

const swipe = [3, 9, 20, 36, 40, 31, 24, 16, 12, 8, 5, 3, 2, 1]
const tail = [22, 20, 18, 16, 14, 12, 10, 9, 8, 7, 6, 5, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1]
replay('session', at(0, swipe), 1, [], controls => controls.update(controls.map, frame, { session: true }))
replay('single-with-tail', [...at(0, swipe), ...at(168, tail), ...at(432, Array(39).fill(1))], 0, [1])
replay('diagonal', at(0, swipe).map(([t, x]) => [t, x, x * 0.92]), 1, [])
replay('vertical', at(0, swipe).map(([t, x]) => [t, x, x * 2]), 1, [])
replay('reverse-mid-inertia', [...at(0, swipe), ...at(168, [4, 3, 2, 1, -2, -7, -12, -25, -35, -48, -20, -10])], 1, [2, 1])
replay('two-flicks', [...at(0, swipe), ...at(168, tail), ...at(462, swipe)], 0, [1, 2])
replay('gentle-second', [...at(0, swipe), ...at(168, tail), ...at(448, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 10, 9, 7, 4, 2, 1])], 0, [1, 2])
replay('reverse', [...at(0, swipe), ...at(168, tail), ...at(462, swipe, -1)], 1, [2, 1])
replay('during-slide', [...at(0, swipe), ...at(368, swipe)], 0, [1, 2])
replay('edge-reverse', [...at(0, swipe), ...at(254, swipe, -1)], 2, [1])
replay('two-separated', [...at(0, swipe), ...at(740, swipe)], 0, [1, 2])
replay('minimal-quick', [[0, 85], [290, -87]], 1, [2, 1])
replay('minimal-tail', [[0, 85], [125, 13], [245, 5], [370, 1], [450, -87]], 1, [2, 1])
replay('early-reverse', [[0, 95], [144, -100]], 1, [2, 1])
replay('continuous-acceleration', [...at(0, swipe), ...at(168, tail), ...at(432, swipe)], 0, [1, 2])
replay('same-way-noisy-tail', [...at(0, swipe), ...at(168, [11, 10, 8, 7, 12, 6, 6, 4, 8, 6, 4, 3, 7, 3, 2, 2, 1, 4, 2, 1, 1, 1, 1])], 0, [1])
replay('same-way-fast-start', at(0, [4, 9, 16, 19, 28, 38, 55, 71, 79, 86, 84, 79, 65, 65, 54, 43, 35, 28, 26, 20, 19, 18, 13, 10, 9, 8, 7, 5, 4, 4, 3, 2, 1]), 0, [1])
replay('inertia-repeated', [...at(0, swipe), ...at(168, tail), ...at(432, swipe), ...at(600, tail), ...at(886, swipe, -1), ...at(1054, tail, -1)], 0, [1, 2, 1])
replay('gentle-opposite', [...at(0, swipe), ...at(168, tail), ...at(448, Array(36).fill(-2))], 0, [1, 0])
replay('tail-twitch', [...at(0, swipe), ...at(168, [10, 9, 6, 4, 3, 2, -1, 2, 1, -1, 1, 1, 1, 1])], 0, [1])
replay('long-single', at(0, [1, 3, 6, 7, 9, 10, 10, 9, 9, 8, 6, 5, 5, 7, 8, 9, 10, 10, 8, 7, 6, 5, 4, 3, 4, 3, 3, 1]), 0, [1])
replay('button-drag', at(0, swipe), 1, [], controls => controls.press({ x: frame.x, y: frame.y }))

const scroll = (x, touch_phase = 'moved') => ({ delta: { x, y: 0 }, touch_phase })

test('每次原生 started 都能向下一區移動，過場中再滑無須點按或等候', () => {
  const controls = input()
  controls.wheel(scroll(-72, 'started'), 0)
  controls.wheel(scroll(0, 'ended'), 13)
  controls.wheel(scroll(0, 'started'), 29)
  controls.wheel(scroll(-66), 40)
  assert.equal(controls.current.id, 'docs')
})

test('起手水平後轉為垂直捲動，橫向累積達門檻也不切頁或留在預覽位置', () => {
  const controls = input()
  controls.wheel(scroll(-8, 'started'), 0)
  for (let i = 1; i <= 7; i++) {
    controls.wheel({ delta: { x: -8, y: 34 }, touch_phase: 'moved' }, i * 12)
  }
  assert.equal(controls.current.id, 'accounts')
  assert.equal(controls.preview, 0)
  controls.wheel(scroll(-80, 'started'), 110)
  assert.equal(controls.current.id, 'checkout')
})

test('原生手勢結束、取消或縮放後，短滑的位移歸零，不能累積到下次滑動', () => {
  for (const phase of ['ended', 'cancelled', 'pinch']) {
    const controls = input()
    controls.wheel(scroll(-35, 'started'), 0)
    if (phase === 'pinch') controls.pinch()
    else controls.wheel(scroll(0, phase), 12)
    controls.wheel(scroll(-25), 20)
    assert.equal(controls.current.id, 'accounts', phase)
  }
})

test('同一個明確 started 的手勢中途停頓再加速仍只翻一頁，ended 後的慣性不另算', () => {
  const controls = input()
  controls.wheel(scroll(-70, 'started'), 0)
  controls.wheel(scroll(-90), 170)
  controls.wheel(scroll(0, 'ended'), 174)
  controls.wheel(scroll(-60), 188)
  assert.equal(controls.current.id, 'checkout')
})

test('球內拖曳轉動視角，來回換頁後每個工作區保留各自的方向', () => {
  const controls = input()
  controls.press(frame)
  controls.move({ x: frame.x + frame.radius, y: frame.y - frame.radius })
  const turned = { ...controls.view }
  assert.ok(turned.yaw > 1 && turned.pitch < -1)
  controls.release({ x: frame.x + frame.radius, y: frame.y - frame.radius })
  controls.step(1)
  assert.equal(controls.view.yaw, 0)
  controls.step(-1)
  assert.deepEqual(controls.view, turned)
})

test('球外水平拖曳只換頁，短拖和偏垂直拖曳不換頁或旋轉', () => {
  const controls = input(1)
  const origin = { x: 110, y: frame.y }
  for (const [dx, dy] of [[-15, 0], [45, 100], [-68, 3]]) {
    controls.press(origin)
    controls.release({ x: origin.x + dx, y: origin.y + dy })
  }
  assert.equal(controls.current.id, 'docs')
  controls.step(-1)
  assert.deepEqual([controls.view.yaw, controls.view.pitch], [0, 0])
})

const point = {
  x: frame.x, y: frame.y, r: 22,
  node: { address: 'lab/t1', created: 1234, space: 'accounts' },
  label: { x: 950, y: 208, w: 120, h: 42 },
}

test('輕點節點或標籤能辨認同一個目標，切回後保留選取，輕微晃動不旋轉', () => {
  for (const position of [frame, { x: 965, y: 214 }]) {
    const controls = input()
    controls.press(position, [point])
    const result = controls.release({ x: position.x + 2, y: position.y })
    assert.equal(result?.node.address, 'lab/t1')
    controls.step(1)
    assert.equal(controls.view.selected, undefined)
    controls.step(-1)
    assert.equal(controls.view.selected.address, 'lab/t1')
    assert.equal(controls.view.yaw, 0)
  }
})

test('從節點拖出去又回到原位，放手不能送出開啟 session 的選取', () => {
  const controls = input()
  controls.press(frame, [point])
  controls.move({ x: frame.x - 100, y: frame.y })
  assert.ok(controls.view.yaw < 0)
  assert.equal(controls.release(frame), undefined)
  assert.equal(controls.view.selected, undefined)
  assert.equal(controls.view.yaw, 0)
})

test('手勢途中失去按鍵或視窗焦點，下一次雙指滑動不用先點擊', () => {
  const controls = input()
  controls.press(frame, [point])
  controls.move({ x: frame.x - 40, y: frame.y })
  controls.cancel()
  controls.wheel(scroll(-70))
  assert.equal(controls.current.id, 'checkout')
  assert.equal(controls.release(frame), undefined)
})

test('換頁不循環，左右鍵之外的快捷鍵與 session 的按鍵不被攔截', () => {
  const controls = input()
  controls.key('left')
  assert.equal(controls.current.id, 'accounts')
  controls.key('right')
  controls.key('cmd-left')
  assert.equal(controls.current.id, 'checkout')
  controls.key('left')
  controls.update(controls.map, frame, { session: true })
  controls.key('right')
  assert.equal(controls.current.id, 'accounts')
})

test('同址任務重建後，不讓原本選取位置指向新工作', () => {
  const controls = input()
  controls.current.nodes = [point.node]
  controls.press(frame, [point])
  controls.release(frame)
  controls.current.nodes = [{ ...point.node, created: 4231 }]
  controls.update(controls.map, frame)
  assert.equal(controls.view.selected, undefined)
})

test('選取跟著原工作，更新名稱仍保留，換程式或同址重啟就清除', () => {
  const node = { ...point.node, program: 'codex', generation: 7 }
  for (const change of [{ program: 'claude-code' }, { generation: 8 }]) {
    const controls = input()
    controls.current.nodes = [node]
    controls.press(frame, [{ ...point, node }])
    controls.release(frame)
    controls.current.nodes = [{ ...node, name: 'Review' }]
    controls.update(controls.map, frame)
    assert.equal(controls.view.selected?.address, node.address)
    controls.current.nodes = [{ ...node, ...change }]
    controls.update(controls.map, frame)
    assert.equal(controls.view.selected, undefined)
  }
})

test('未達切頁意圖只跟手預覽，結束即回正，降低動態效果時不位移', () => {
  const controls = input()
  controls.wheel(scroll(-18))
  assert.ok(controls.preview < 0)
  controls.wheel(scroll(0, 'ended'))
  assert.equal(controls.preview, 0)
  controls.update(controls.map, frame, { reduced: true })
  controls.wheel(scroll(-16, 'started'))
  assert.equal(controls.preview, 0)
  controls.wheel(scroll(-60))
  assert.equal(controls.current.id, 'checkout')
})

test('球外拖曳跟著手指移動，取消後不選取或翻頁', () => {
  const controls = input()
  controls.press({ x: 210, y: frame.y })
  controls.move({ x: 120, y: frame.y })
  assert.ok(controls.preview < 0)
  controls.cancel()
  assert.equal(controls.preview, 0)
  assert.equal(controls.current.id, 'accounts')
})

test('按住時換區不會帶著舊的點選，移除工作區後也不會卡在拖曳', () => {
  const controls = input()
  controls.press(frame, [point])
  controls.update(controls.map.slice(1), frame)
  assert.equal(controls.release(frame), undefined)
  controls.wheel(scroll(-68))
  assert.equal(controls.current.id, 'docs')
})

test('每次 Herdr 更新 active 及節點資料後，慣性不多跳，緊接的下次滑動仍有效', () => {
  const controls = input()
  const moves = []
  for (const [time, x] of [...at(0, swipe), ...at(168, tail), ...at(432, swipe)]) {
    const old = controls.current.id
    controls.wheel(scroll(-x), time)
    if (controls.current.id !== old) moves.push(controls.current.id)
    controls.update(controls.map.map(space => ({ ...space, active: space === controls.current })), frame)
  }
  assert.deepEqual(moves, ['checkout', 'docs'])
})

test('圖譜切到 session 或空工作區清單時，不可用過期的節點選取', () => {
  const controls = input()
  for (const map of [controls.map, []]) {
    controls.update(map, frame, { session: map.length > 0 })
    controls.press(frame, [point])
    assert.equal(controls.release(frame), undefined)
  }
})

test('球體轉向側面仍能個別點選並列的主 agent', () => {
  const controls = input()
  const nodes = [{ address: 't1' }, { address: 't2' }]
  controls.press(frame)
  controls.release({ x: frame.x + frame.radius * 0.84, y: frame.y })
  const points = project(nodes, arrange(nodes), frame, controls.view)
  for (const p of points) {
    controls.press(p, points)
    assert.equal(controls.release(p)?.node.address, p.node.address)
  }
})

test('收到 started 但沒有 ended 的裝置，長尾消退後同向再加速仍可連滑', () => {
  const controls = input()
  controls.wheel(scroll(0, 'started'), 0)
  for (const [t, x] of [...at(0, swipe), ...at(168, tail), ...at(432, swipe)]) {
    controls.wheel(scroll(-x), t)
  }
  assert.equal(controls.current.id, 'docs')
})

test('原生 ended 帶來最後一筆位移時也算在這一次手勢內', () => {
  const controls = input()
  controls.wheel(scroll(-45, 'started'), 0)
  controls.wheel(scroll(-17, 'ended'), 13)
  assert.equal(controls.current.id, 'checkout')
})

test('離開視窗時取消舊拖曳，游標停回背景中的圖譜時也能累積位移', () => {
  const controls = input()
  controls.press(frame)
  controls.update(controls.map, frame, { active: false })
  for (const t of [0, 15, 30]) {
    controls.wheel(scroll(-25), t)
    if (controls.current.id === 'accounts') controls.update(controls.map, frame, { active: false })
  }
  assert.equal(controls.current.id, 'checkout')
})

test('從球心往右下拖曳，正面的字流和同一方向的分支同步轉向', () => {
  const controls = input()
  const branch = { address: 't2', parent: 't1' }
  const coords = new Map([['t2', { x: 0, y: 0, z: 1 }]])
  const ink = () => projectSurface(frame, controls.view)
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  const front = ink().sort((a, b) => distance(a, frame) - distance(b, frame))[0]
  assert.ok(distance(front, frame) < 20)

  controls.press(frame)
  controls.move({ x: frame.x + 90, y: frame.y + 75 })
  const moved = ink().find(glyph => glyph.id === front.id)
  const [point] = project([branch], coords, frame, controls.view)
  assert.ok(moved.x > frame.x + 100 && moved.y > frame.y + 80)
  assert.ok(distance(moved, point) < 25)
})

test('字流轉到球緣時縮小，轉到背面被遮住，反向拖回會回到原位', () => {
  const controls = input()
  const ink = () => projectSurface(frame, controls.view)
  const front = ink().find(g => Math.hypot(g.x - frame.x, g.y - frame.y) < 20)
  const locate = () => ink().find(g => g.id === front.id)

  controls.press(frame)
  controls.move({ x: frame.x + frame.radius * 0.6, y: frame.y })
  const edge = locate()
  assert.ok(edge.x > frame.x + frame.radius * 0.9)
  assert.ok(edge.size < front.size)

  controls.move({ x: frame.x + frame.radius, y: frame.y })
  assert.equal(locate(), undefined)
  assert.ok(ink().some(g => Math.hypot(g.x - frame.x, g.y - frame.y) < 20))
  controls.release(frame)
  assert.deepEqual(locate(), front)
})

test('雙指換頁時，原球連續滑向左側並縮小，右側球同時滑入並放大', () => {
  const controls = input()
  const pair = now => controls.globes(now).slice(0, 2)
  const first = pair(0)
  controls.wheel(scroll(-77, 'started'), 0)
  controls.update(controls.map.map(space => ({ ...space, active: space === controls.current })), frame)
  let [left, right] = first
  for (const now of [40, 100, 160, 500]) {
    const [outgoing, incoming] = pair(now)
    assert.equal(outgoing.space.id, 'accounts')
    assert.equal(incoming.space.id, 'checkout')
    assert.ok(outgoing.x < left.x && outgoing.radius < left.radius)
    assert.ok(incoming.x < right.x && incoming.radius > right.radius)
    assert.ok(outgoing.x < incoming.x)
    left = outgoing
    right = incoming
  }
  assert.equal(right.x, frame.x)
  assert.equal(right.radius, frame.radius)
  assert.equal(left.radius, first[1].radius)
})

test('短滑時兩顆球都跟著手指移動，放手從當下位置滑回，焦點留在原區', () => {
  const controls = input()
  const start = controls.globes(0)
  controls.wheel(scroll(-16, 'started'), 0)
  const first = controls.globes(5)
  controls.wheel(scroll(-18), 10)
  const held = controls.globes(20)
  for (const i of [0, 1]) {
    assert.ok(start[i].x > first[i].x && first[i].x > held[i].x)
  }
  controls.wheel(scroll(0, 'ended'), 20)
  assert.deepEqual(controls.globes(20), held)
  const back = controls.globes(80)
  for (const i of [0, 1]) assert.ok(held[i].x < back[i].x && back[i].x < start[i].x)
  assert.deepEqual(controls.globes(500), start)
  assert.equal(controls.current.id, 'accounts')
})

test('手勢未放開時按方向鍵，從預覽位置滑入指定工作區，不會卡住', () => {
  const controls = input()
  controls.wheel(scroll(-22, 'started'))
  const held = controls.globes()[1]
  controls.key('right')
  assert.ok(held.x > frame.x)
  const settled = controls.globes(Date.now() + 500).find(g => g.space.id === 'checkout')
  assert.equal(settled.x, frame.x)
  assert.equal(settled.radius, frame.radius)
})

test('降低動態效果直接到站，隨即恢復一般模式不會補播上一頁', () => {
  const controls = input()
  controls.update(controls.map, frame, { reduced: true })
  controls.wheel(scroll(-70, 'started'), 0)
  const destination = now => controls.globes(now).find(g => g.space.id === 'checkout')
  assert.equal(destination(0).x, frame.x)
  controls.update(controls.map.map(space => ({ ...space, active: space === controls.current })), frame)
  assert.equal(destination(70).x, frame.x)
  assert.equal(destination(70).radius, frame.radius)
})

test('滑動途中立刻反滑，從目前看見的位置折返，不會先跳到下一頁', () => {
  const controls = input()
  const outgoing = now => controls.globes(now).find(g => g.space.id === 'accounts')
  controls.wheel(scroll(-20, 'started'), 0)
  const held = outgoing(10)
  controls.wheel(scroll(-60), 10)
  assert.ok(Math.abs(outgoing(10).x - held.x) < 1)
  const turning = outgoing(120)
  assert.ok(turning.x < held.x)
  controls.wheel(scroll(80, 'started'), 120)
  assert.ok(Math.abs(outgoing(120).x - turning.x) < 1)
  assert.ok(outgoing(200).x > turning.x && outgoing(200).radius > turning.radius)
  assert.equal(outgoing(500).x, frame.x)
})

test('相鄰球只投影與視窗相交的字流，邊緣露出一部分的字也保留', () => {
  const controls = input(1)
  for (const page of controls.globes().filter(page => page.space !== controls.current)) {
    // Turn the grid across the edge so both sides contain partial tiles.
    const view = { yaw: 0.5, pitch: 0.5 }
    const full = projectSurface({ ...frame, radius: page.radius }, view)
    const visible = projectSurface({ ...frame, x: page.x, radius: page.radius }, view)
    const inside = full.filter(({ x, size }) => {
      const centre = x + page.x - frame.x
      return centre + size / 2 > 0 && centre - size / 2 < frame.width
    })
    assert.ok(visible.length < full.length / 2)
    assert.deepEqual(visible.map(tile => tile.id), inside.map(tile => tile.id))
    assert.ok(visible.some(({ x }) => x < 0 || x > frame.width))
  }
})

test('換頁與拖曳時，每球在 120 個圖塊內保留字流密度與球緣', () => {
  const controls = input()
  controls.press(frame)
  for (const [dx, dy] of [[0, 0], [110, 68], [360, 208], [-135, -300]]) {
    controls.move({ x: frame.x + dx, y: frame.y + dy })
    const ink = projectSurface(frame, controls.view)
    assert.ok(ink.length <= 120, `每球送出 ${ink.length} 個圖塊`)
    // Sum of projected tile areas includes overlap at the limb. Before batching
    // this was ~1.5 times the disk, with the outer tiles reaching the lit rim.
    const area = ink.reduce((sum, tile) => sum + tile.size ** 2, 0)
    // Measure the furthest glyph in the patch, including diagonal corners.
    const edge = Math.max(...ink.map(tile => Math.hypot(
      Math.abs(tile.x - frame.x) + tile.size * 0.45,
      Math.abs(tile.y - frame.y) + tile.size * 0.45,
    )))
    assert.ok(area > 1.25 * Math.PI * frame.radius ** 2)
    assert.ok(edge > frame.radius * 0.99 && edge < frame.radius * 1.01)
  }
})

test('滑鼠送出重複位置或已到旋轉極限時，不要求再畫相同視角', () => {
  const controls = input()
  controls.press(frame)
  assert.equal(controls.move({ x: frame.x + 1, y: frame.y }), false)
  const position = { x: frame.x + 50, y: frame.y + 400 }
  assert.equal(controls.move(position), true)
  assert.equal(controls.move(position), false)
  assert.equal(controls.move({ ...position, y: position.y + 100 }), false)
  assert.equal(controls.move(frame), true)
  assert.equal(controls.view.yaw, 0)
  assert.equal(controls.view.pitch, 0)
  assert.equal(controls.release(frame), undefined)
})

test('轉動時剛露出球緣的字流透明度仍在 GPUI 的範圍內', () => {
  let faded = false
  for (let i = 0; i < 100; i++) {
    const ink = projectSurface(frame, { yaw: i / 100, pitch: i / 400 })
    if (ink.some(tile => tile.opacity < 0.01)) faded = true
    assert.ok(ink.every(tile => tile.opacity >= 0 && tile.opacity <= 1))
  }
  assert.ok(faded)
})

test('連滑第三次已切到 docs，追蹤更新先帶舊工作區時，球的位置與大小仍連續', () => {
  const controls = input(1)
  const publish = id => controls.update(controls.map.map(s => ({ ...s, active: s.id === id })), frame)
  const move = (dx, at) => {
    controls.wheel(scroll(dx, 'started'), at)
    controls.wheel(scroll(0, 'ended'), at)
  }
  const checkout = now => controls.globes(now).find(g => g.space.id === 'checkout')
  move(75, 2663)
  publish('accounts')
  move(-75, 2753)
  publish('checkout')
  const before = checkout(2847)
  move(-75, 2847)
  publish('checkout')
  const delayed = checkout(2847)
  assert.equal(controls.current.id, 'docs')
  assert.ok(Math.abs(delayed.x - before.x) < 1e-9)
  assert.ok(Math.abs(delayed.radius - before.radius) < 1e-9)
  publish('docs')
  const next = checkout(2859)
  assert.ok(next.x < delayed.x && next.x > frame.x)
  assert.ok(next.radius > delayed.radius)
  assert.equal(controls.globes(3300).find(g => g.space.id === 'docs').x, frame.x)
})
