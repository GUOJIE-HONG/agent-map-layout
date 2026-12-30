import { image } from 'gpui-kit'
import { projectSurface } from './projection.js'

// Keep the centre dim so the task names stay legible. Let the light
// increase towards the rim, then fade each strand out at the horizon.
export function surface(frame, view) {
  return projectSurface(frame, view).map(({ x, y, size, tile, z }) => {
    const opacity = Math.min(1, (1.13 - z) * 1.25, (z - 0.14) * 11)
    return image('mods/agent-map/strand-' + tile + '.png').absolute()
      .left(x - size / 2).top(y - size / 2).size(size).opacity(opacity)
  })
}
