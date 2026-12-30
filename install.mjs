import { constants, copyFileSync, lstatSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const destination = process.argv[2] || process.env.HERDR_APP_HOME
if (!destination || process.argv.length > 3) {
  console.error('請指定 Herdr 設定目錄，例如 node install.mjs "$HOME/.config/herdr-app"')
  process.exit(2)
}

const source = dirname(fileURLToPath(import.meta.url))
const home = resolve(destination)
const mod = 'mods/agent-map'
// Publish the layout last. Do not replace even a dangling symlink or an empty mod.
const layouts = ['layouts/agent-map.svg', 'layouts/agent-map.json']
for (const path of [mod, ...layouts]) {
  const target = join(home, path)
  if (lstatSync(target, { throwIfNoEntry: false })) {
    console.error('已取消安裝，保留既有檔案或目錄 ' + target)
    process.exit(1)
  }
}

function install(path) {
  copyFileSync(join(source, path), join(home, path), constants.COPYFILE_EXCL)
}

for (const parent of ['mods', 'layouts']) mkdirSync(join(home, parent), { recursive: true })
mkdirSync(join(home, mod))
install(join(mod, 'mod.json'))
for (const file of readdirSync(join(source, mod))) {
  if (/\.(js|mjs|svg|png)$/.test(file)) install(join(mod, file))
}
layouts.forEach(install)
console.log('Agent Map 已安裝到 ' + home + '。請從 Herdr 的 layout 選單開啟。')
