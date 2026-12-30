import { nodeKey } from './graph.js'
import { activityDuration, fadeDuration } from './tracking.js'

export function activityTrails(space, now) {
  const tools = space.trails ?? []
  const trails = []
  // Keep isolated calls intact. Under load let a burst share a pulse;
  // taking the first event avoids restarting it with each new report.
  const seen = tools.length > 8 ? new Set() : null
  for (const tool of tools) {
    const progress = (now - tool.at) / activityDuration(tool.kind)
    if (progress < 0 || progress >= 1) continue
    if (seen) {
      const key = tool.target + ':' + tool.kind + ':' + Math.floor(tool.at / 750)
      if (seen.has(key)) continue
      seen.add(key)
    }
    trails.push({ target: tool.target, kind: tool.kind, progress })
  }
  for (const node of space.nodes) {
    if (node.relation !== 'delegation') continue
    const at = node.kind === 'internal' ? node.delegatedAt : node.created
    const progress = (now - at) / 1200
    if (Number.isFinite(at) && progress >= 0 && progress < 1) {
      trails.push({ kind: 'delegate', source: node.parent, target: nodeKey(node), progress })
    }
  }
  for (const node of space.departing ?? []) {
    const progress = (now - node.fadeAt) / fadeDuration
    if (node.parent && progress >= 0 && progress < 1) {
      trails.push({ kind: 'return', source: nodeKey(node), target: node.parent, progress })
    }
  }
  return trails
}
