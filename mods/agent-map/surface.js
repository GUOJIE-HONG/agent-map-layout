import { image } from 'gpui-kit'
import { projectSurface } from './projection.js'

// Cull in viewport coordinates, then draw relative to the moving globe.
export function surface(frame, view, centre) {
  const offset = centre - frame.x
  return projectSurface({ ...frame, x: centre }, view).map(({ x, y, size, tile, opacity }) =>
    image('mods/agent-map/strand-' + tile + '.png').absolute()
      .left(x - offset - size / 2).top(y - size / 2).size(size).opacity(opacity))
}
