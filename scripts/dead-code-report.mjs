#!/usr/bin/env node
/**
 * src/ 代码去向报告（2026-12-05）：把 src 下每个源文件分进唯一的桶。
 *
 *   在跑        真实 Vite 构建的模块图（入口 src/main.tsx，含动态 import 与
 *              import.meta.glob）——会进安装包的代码
 *   仅类型      活代码只以 `import type` / `export type … from` 引用它（含传递
 *              闭包）：编译期需要，不进安装包
 *   仅测试用    应用不引用，只有门禁测试在运行时用到（测试辅助/被测上游模块）
 *   测试        *.test.*；门禁测试 = vitest.config.ts 的 include
 *   孤儿        谁都不引用的源文件 —— 应为 0，否则退出码 1
 *
 * 用法（仓库根，跑一次真实构建，不落盘，约 1–2 分钟）：
 *   node scripts/dead-code-report.mjs            汇总
 *   node scripts/dead-code-report.mjs --list 桶名  列出某桶文件（在跑/仅类型/仅测试用/测试/孤儿）
 *   npm run deadcode
 *
 * 为什么不用正则做「在跑」：运行时可达只有打包器知道（tree-shake、别名、
 * query import、glob 都在里面）。正则只用来补「类型边」和测试闭包。
 *
 * 历史口径（AGENTS.md 三十四/三十五）：12-03 两轮已删 544 个文件；之后
 * 「仅类型」一桶是 2026-12-02「单一类型宇宙」的产物（不手写近似类型，一律
 * 指上游真身），要删它必须先改活代码里的类型引用。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(ROOT, 'src').replace(/\\/g, '/')
const normId = (p) => p.replace(/\\/g, '/').replace(/\?.*$/, '').replace(/^\u0000/, '')
const toRel = (p) => normId(p).slice(SRC.length + 1)
const isTest = (p) => /\.test\.tsx?$/.test(p)
const isDts = (p) => /\.d\.ts$/.test(p)
const stripQuery = (s) => s.split('?')[0]
const argList = process.argv.indexOf('--list') >= 0 ? process.argv[process.argv.indexOf('--list') + 1] : null

// ── 1. 真实构建的运行时可达集 ──
const { output } = await build({
  root: ROOT,
  configFile: path.join(ROOT, 'vite.config.ts'),
  logLevel: 'silent',
  // cssMinify 关掉只为压掉产品构建里既有的两条 esbuild CSS 警告噪音；压缩与否不改模块图
  build: { write: false, cssMinify: false, outDir: path.join(ROOT, 'node_modules/.vite/dead-code-report-out'), emptyOutDir: false, sourcemap: false },
})
const running = new Set()
for (const chunk of output) {
  for (const id of Object.keys(chunk.modules ?? {})) {
    const n = normId(id)
    if (n.startsWith(SRC + '/')) running.add(n.slice(SRC.length + 1))
  }
}

// ── 2. 源文件全集与门禁测试 ──
const walk = (dir, out) => {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = dir + '/' + ent.name
    if (ent.isDirectory()) walk(p, out)
    else if (/\.(ts|tsx|css)$/.test(ent.name)) out.push(p)
  }
  return out
}
const all = walk(SRC, []).map(toRel).sort()
const lineCount = new Map(all.map((p) => [p, readFileSync(SRC + '/' + p, 'utf8').split('\n').length]))
const globToRe = (glob) =>
  new RegExp(
    '^' +
      glob
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\*\//g, '(?:.+/)?')
        .replace(/\*\*/g, '.*')
        .replace(/\*/g, '[^/]*') +
      '$',
  )
const cfg = readFileSync(path.join(ROOT, 'vitest.config.ts'), 'utf8')
const incAt = cfg.indexOf('include: [')
const incBlock = cfg.slice(incAt, cfg.indexOf('],', incAt))
const includeRes = [...incBlock.matchAll(/'([^']+)'/g)].map((m) => globToRe(m[1]))
const isGateTest = (p) => isTest(p) && includeRes.some((re) => re.test('src/' + p))

// ── 3. import 图（语句级，区分「只搬类型」的边）──
const tryExt = (abs) => {
  const base = abs.replace(/\.(js|mjs)$/, '')
  for (const cand of [abs, base, base + '.ts', base + '.tsx', base + '/index.ts', base + '/index.tsx']) {
    if (existsSync(cand) && statSync(cand).isFile() && /\.(ts|tsx)$/.test(cand)) return cand
  }
  return null
}
const resolve = (spec, fromAbs) => {
  let base = null
  if (spec.startsWith('.')) base = path.resolve(path.dirname(fromAbs), spec)
  else if (spec.startsWith('@/')) base = SRC + '/' + spec.slice(2)
  else if (spec === '@hermes/shared') base = SRC + '/shared/index'
  else if (spec.startsWith('@hermes/shared/')) base = SRC + '/shared/' + spec.slice('@hermes/shared/'.length)
  else if (spec === '@hermes/plugin-sdk') base = SRC + '/sdk/index'
  else if (spec === 'react-router') base = SRC + '/hermes-shim/react-router'
  return base ? tryExt(base) : null
}
const onlyTypeSpecifiers = (names) =>
  names
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .every((x) => x.startsWith('type '))
const statements = (src) => {
  const out = []
  let m
  for (const re of [/import\s+type\s[^;]*?\sfrom\s*['"]([^'"\n]+)['"]/g, /export\s+type\s+(?:\{[^}]*\}|\*)\s*from\s*['"]([^'"\n]+)['"]/g]) {
    while ((m = re.exec(src))) out.push({ spec: m[1], typeOnly: true })
  }
  const named = /import\s*\{([^}]*)\}\s*from\s*['"]([^'"\n]+)['"]/g
  while ((m = named.exec(src))) out.push({ spec: m[2], typeOnly: onlyTypeSpecifiers(m[1]) })
  for (const re of [
    /import\s+(?!type\s)[\w*${},\s]+?\sfrom\s*['"]([^'"\n]+)['"]/g,
    /export\s+(?!type\s)[\w*{}\s,]*?\sfrom\s*['"]([^'"\n]+)['"]/g,
    /\bimport\(\s*['"]([^'"\n]+)['"]/g,
    /\brequire\(\s*['"]([^'"\n]+)['"]/g,
  ]) {
    while ((m = re.exec(src))) out.push({ spec: m[1], typeOnly: false })
  }
  const sideEffect = /(^|[^\w.$/'"])import\s*['"]([^'"\n]+)['"]/gm
  while ((m = sideEffect.exec(src))) out.push({ spec: m[2], typeOnly: false })
  return out.map((s) => ({ ...s, spec: stripQuery(s.spec) }))
}
const edges = new Map()
const edgeKinds = new Map()
for (const p of all) {
  if (!/\.(ts|tsx)$/.test(p)) continue
  const set = new Set()
  for (const st of statements(readFileSync(SRC + '/' + p, 'utf8'))) {
    const t = resolve(st.spec, SRC + '/' + p)
    if (!t) continue
    const r = toRel(t)
    set.add(r)
    const k = p + '->' + r
    const prev = edgeKinds.get(k)
    edgeKinds.set(k, st.typeOnly ? (prev === 'value' ? 'both' : 'type') : prev === 'type' ? 'both' : 'value')
  }
  edges.set(p, set)
}
const isTypeEdge = (u, v) => edgeKinds.get(u + '->' + v) === 'type'
const closure = (roots, pred) => {
  const seen = new Set()
  const stack = [...roots]
  while (stack.length) {
    const p = stack.pop()
    if (seen.has(p)) continue
    seen.add(p)
    for (const t of edges.get(p) ?? []) if (!pred || pred(p, t)) stack.push(t)
  }
  return seen
}

// ── 4. 分桶 ──
const gateTests = all.filter(isGateTest)
const otherTests = all.filter((p) => isTest(p) && !isGateTest(p))
const appRunning = [...running].filter((p) => !isTest(p) && all.includes(p))
const roots = [...appRunning, ...gateTests]
const withTypes = closure(roots)
const runtimeClosure = closure(roots, (u, v) => !isTypeEdge(u, v))
const typeOnly = [...withTypes].filter((p) => !runtimeClosure.has(p))
const testOnly = [...runtimeClosure].filter((p) => !running.has(p) && !isTest(p))
const ambient = all.filter((p) => isDts(p) && !withTypes.has(p))
const accounted = new Set([...withTypes, ...otherTests, ...closure(otherTests), ...ambient])
const orphan = all.filter((p) => !accounted.has(p) && !isTest(p))

const sum = (a) => a.reduce((x, p) => x + (lineCount.get(p) ?? 0), 0)
const total = sum(all)
const buckets = [
  ['在跑', appRunning],
  ['仅类型', typeOnly],
  ['仅测试用', testOnly],
  ['测试', [...gateTests, ...otherTests]],
  ['孤儿', orphan],
]
const pad = (s, n) => String(s).padEnd(n)
console.log(`src/ 共 ${all.length} 个源文件、${total.toLocaleString('en-US')} 行（ts/tsx/css）`)
for (const [name, files] of buckets) {
  const n = sum(files)
  console.log(`${pad(name, 6)} ${String(files.length).padStart(5)} 个文件 ${n.toLocaleString('en-US').padStart(8)} 行  ${String(Math.round((n / total) * 100)).padStart(3)}%`)
}
console.log(`       （另有 ambient .d.ts ${ambient.length} 个：${ambient.join(', ')}）`)
console.log(`       门禁测试 ${gateTests.length} 个 / 非门禁（上游对照）测试 ${otherTests.length} 个`)
if (orphan.length) console.log(`孤儿文件：\n  ${orphan.join('\n  ')}`)
if (argList) {
  const hit = buckets.find(([name]) => name === argList)
  if (!hit) {
    console.error(`未知桶：${argList}（可选：${buckets.map((b) => b[0]).join(' / ')}）`)
    process.exit(2)
  }
  console.log(hit[1].map((p) => `${String(lineCount.get(p)).padStart(6)} ${p}`).join('\n'))
}
process.exit(orphan.length ? 1 : 0)
