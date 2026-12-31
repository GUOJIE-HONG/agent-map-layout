import { div, image } from 'gpui-kit'
import { window } from 'herdr'

// Far to near, in tile heights per cycle. Whole tiles make the restart seamless.
const speeds = [1, 2, 3]
const CYCLE = 12000

// A native loop swings back, which would make the rain rise. Transition each
// layer down once per cycle instead. GPUI only animates a changed target, so a
// cycle takes two paints: one to mount the layers and one to let them fall.
export class Rain {
  cycle = 0

  stop() {
    this.timer?.cancel()
    this.timer = this.phase = null
  }

  schedule(ms, cx, step) {
    this.timer?.cancel()
    this.timer = cx.timer.after(ms, cx => {
      this.timer = null
      step()
      if (window()?.visible) cx.notify()
    })
  }

  restart() {
    this.cycle++
    this.phase = 'mount'
  }

  layers({ width, height }, still, cx) {
    const scale = Math.max(width / 1440, height / 900)
    const tile = scale * 900
    // Reading this here also renders again when a hidden window returns.
    const visible = window()?.visible
    if (still || !visible) this.stop()
    // Opening the details panel narrows the map and mounts it elsewhere.
    else if (!this.phase || width !== this.width || height !== this.height) this.restart()
    this.width = width
    this.height = height
    if (this.phase === 'mount') {
      // Dragging can paint faster than this delay. Rearming it on every paint
      // would hold the rain still until the pointer slows down.
      if (!this.timer) this.schedule(16, cx, () => { this.phase = 'start' })
    } else if (this.phase === 'start') {
      this.phase = 'fall'
      this.schedule(CYCLE, cx, () => this.restart())
    }
    return speeds.map((speed, layer) => {
      const strip = div().id('rain-' + layer + '-' + this.cycle).absolute()
        .left((width - scale * 1440) / 2).top(this.phase === 'fall' ? 0 : -speed * tile)
        .w(scale * 1440).h((speed + 1) * tile)
      for (let i = 0; i <= speed; i++) {
        strip.child(image('mods/agent-map/rain-' + layer + '.png').absolute()
          .left(0).top(i * tile).w(scale * 1440).h(tile))
      }
      return this.phase ? strip.transition('top', { duration: CYCLE, easing: 'linear' }) : strip
    })
  }
}
