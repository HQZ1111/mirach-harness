/**
 * 把 hermes-bots 的 TSX 工程打成运行时磁盘插件（单文件 plugin.js）。
 *
 * 关键约束：宿主也直接 import 这些模块（bot-state / data / canonical-* 等），
 * 插件包里的副本必须是**同一实例**（nanostores atom 才有意义）。做法：
 *   · 凡是宿主 import 过的插件模块（以及 `@/lib/ease`）在 esbuild 里标成
 *     external `@host/...`；
 *   · 同时生成本文件旁的 `host-modules.generated.ts`，静态 import 这些模块；
 *   · runtime-loader 把 `@host/...` 重写成这些模块命名空间的 blob shim。
 * 其余相对模块全部内联进 plugin.js。
 *
 * 运行：node scripts/build-bots-plugin.mjs
 */
import { build } from 'esbuild'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const pluginDir = path.join(root, 'src/hermes-mirror/plugins/hermes-bots')
const srcDir = path.join(root, 'src')

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(p)
  }
  return out
}

// 宿主（插件目录之外）import 到的 bots 模块 = 必须共享的模块。
const shared = new Set()
for (const file of walk(srcDir)) {
  if (file.startsWith(pluginDir + path.sep)) continue
  const text = readFileSync(file, 'utf8')
  for (const m of text.matchAll(/from\s+'(@\/hermes-mirror\/plugins\/hermes-bots\/[^']+)'/g)) {
    shared.add(m[1])
  }
}
shared.add('@/lib/ease')

function resolveShared(rel, resolveDir) {
  const abs = path.resolve(resolveDir, rel)
  for (const ext of ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx']) {
    const candidate = abs + ext
    if (shared.has(candidate.replace(root, srcDir)) || false) return candidate
  }
  return null
}

const plugin = {
  name: 'host-shared',
  setup(b) {
    b.onResolve({ filter: /^@\// }, (args) => {
      if (!shared.has(args.path)) return null
      return { path: '@host/' + args.path.slice(2), external: true }
    })
    b.onResolve({ filter: /^\./ }, (args) => {
      const abs = path.resolve(args.resolveDir, args.path)
      const rel = abs.startsWith(srcDir + path.sep) ? abs.slice(srcDir.length + 1).split(path.sep).join('/') : null
      if (!rel) return null
      const spec = '@/' + rel
      for (const ext of ['', '.ts', '.tsx', '.js', '.jsx']) {
        if (shared.has(spec + ext)) return { path: '@host/' + rel + ext, external: true }
      }
      return null
    })
  },
}

await build({
  absWorkingDir: root,
  entryPoints: [path.join(pluginDir, 'plugin.tsx')],
  outfile: path.join(pluginDir, 'plugin.js'),
  bundle: true,
  format: 'esm',
  jsx: 'automatic',
  target: 'es2022',
  external: ['@hermes/plugin-sdk', 'react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
  plugins: [plugin],
  logLevel: 'info',
})

const entries = [...shared].sort()
const lines = [
  '/** 生成文件（scripts/build-bots-plugin.mjs）：宿主与 bots 插件共享的模块实例。 */',
  ...entries.map((spec, i) => `import * as m${i} from '${spec}'`),
  '',
  'export const HOST_MODULES: Record<string, Record<string, unknown>> = {',
  ...entries.map((spec, i) => `  '@host/${spec.slice(2)}': m${i} as unknown as Record<string, unknown>,`),
  '}',
  '',
]
writeFileSync(path.join(root, 'src/hermes-shim/contrib/host-modules.generated.ts'), lines.join('\n'))
console.log(`bots plugin built; ${entries.length} shared host modules`)
