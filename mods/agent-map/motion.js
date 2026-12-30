const stride = frame => frame.x + frame.radius * 0.1

// Measure the centre in pages. A new gesture picks up the displayed
// position, even while the previous gesture is still settling.
export class Carousel {
  constructor(page) {
    this.page = page
    this.drag = 0
  }

  position(now) {
    if (!this.slide) return this.page
    const { from, start, duration } = this.slide
    const t = Math.max(0, (now - start) / duration)
    if (t >= 1) {
      this.slide = null
      return this.page
    }
    return this.page + (from - this.page) * (1 - t) ** 2 * (1 + t)
  }

  move(page, preview, frame, now) {
    const drag = -preview / stride(frame)
    if (this.page === page && this.drag === drag) return
    const from = this.position(now)
    if (drag) {
      this.page = from + (drag - this.drag)
      this.slide = null
    } else {
      this.page = page
      const duration = Math.abs(from - page) < 0.2 ? 160 : 300
      this.slide = from === page ? null : { from, start: now, duration }
    }
    this.drag = drag
  }
}

export function globes(map, frame, page) {
  const visible = []
  for (let i = Math.max(0, Math.floor(page) - 1); i <= Math.ceil(page) + 1 && i < map.length; i++) {
    const distance = Math.abs(i - page)
    const x = frame.x + (i - page) * stride(frame)
    const radius = frame.radius * (1 - 0.41 * Math.min(1, distance))
    if (x + radius * 1.22 < 0 || x - radius * 1.22 > frame.width) continue
    visible.push({ space: map[i], x, radius, distance })
  }
  return visible
}
