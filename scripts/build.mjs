/**
 * Build lib/ from src/. The host half is copied verbatim (Node built-ins only).
 * The browser half is wrapped in the DSH loader registration format: the source
 * is already CommonJS with a single `react` require supplied by the loader, so
 * no bundler is involved.
 */
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))

await rm(path.join(root, 'lib'), { recursive: true, force: true })
await mkdir(path.join(root, 'lib'), { recursive: true })
await cp(path.join(root, 'src'), path.join(root, 'lib'), { recursive: true })

const source = await readFile(path.join(root, 'src', 'client.js'), 'utf8')
const wrapped = `// Generated from src/client.js by scripts/build.mjs; do not edit.
;(function () {
  const registry = window.__ModuleLoader__
  if (registry === undefined || typeof registry.load !== 'function') {
    console.error('${pkg.name}: window.__ModuleLoader__ is unavailable')
    return
  }
  registry.load({
    id: '${pkg.name}',
    factory: function (require) {
      var module = { exports: {} }
      var exports = module.exports
${source}
      return module.exports
    },
  })
})()
`
await writeFile(path.join(root, 'lib', 'client.js'), wrapped)
console.log(`built lib/ (client.js ${wrapped.length} bytes)`)
