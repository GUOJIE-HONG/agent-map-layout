// Substitute the two native SDK modules. All layout modules run unmodified.
export function resolve(name, context, next) {
  if (name === 'herdr' || name === 'gpui-kit') return { url: import.meta.url, shortCircuit: true }
  return next(name, context)
}

export const host = {}
export const window = () => ({ platform: 'macos', visible: host.visible })
export const theme = () => ({})
export const run = (name, args) => { host.command = { name, args } }
export const openOverlay = spec => {
  host.overlay = spec
  return 'dialog'
}
export const closeOverlay = () => { host.overlay = null }

// A simulated click only sees text and handlers on the rendered GPUI tree.
export function div() {
  const children = []
  const view = new Proxy({
    child(item) { children.push(item); return view },
    children(items) { children.push(...items); return view },
    when(condition, apply) { return condition ? apply(view) : view },
    on_click(action) { view.click = action; return view },
    text() { return children.map(c => typeof c === 'string' ? c : c.text()).join('') },
    button(label) {
      if (Object.hasOwn(view, 'click') && view.text() === label) return view
      for (const child of children) {
        if (typeof child !== 'string') {
          const hit = child.button(label)
          if (hit) return hit
        }
      }
    },
  }, { get: (target, key) => target[key] ?? (() => view) })
  return view
}
export const image = div

export const pickFolder = async () => host.folder
export const checking = () => !host.live
export const agents = () => []
export const terminals = () => host.terminals
export const spaces = () => host.spaces
export const machines = () => [{ name: null, layout: 'ready' }]
export const focused = () => null
export const home = () => '/tmp'
export const appHome = () => '/tmp/demo'
export const shared = () => host.live ? 'agent-map' : null
export const readTextFile = async path => host.read?.(path) ?? null
export const exec = (...args) => host.exec(...args)
export const notify = notice => { host.warning = notice.title }
export const knownAgents = async () => [
  { key: 'codex', run: ['codex', '--no-daemon'], installed: true },
  { key: 'claude', run: ['claude'], installed: true },
]
