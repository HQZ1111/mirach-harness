#!/usr/bin/env node
/**
 * src/ 代码去向报告（2026-12-05）：把 src 下每个源文件分进唯一的桶。
 *
 * 运行时可达只认打包器：Vite 构建时挂一个只读插件，在 generateBundle 里取
 * Rollup 的模块图（getModuleIds / getModuleInfo）与各 chunk 的 modules。类型
 * 引用是编译期擦掉的，打包器看不见，所以「只被引用类型」的边用 TypeScript
 * 语法分析补（import type / 内联 type 说明符 / export type … from /
 * import('x').T）。**不要用正则数 import**：`import { type X } from` 与类型
 * 位置的 `import('…').T` 都会被正则当成运行时引用（v1 就是这么把 4.5 万行
 * 类型文件误标成「仅测试用」的）。
 *
 * 桶（按优先级，每个文件只落一个）：
 *   在跑          chunk.modules 里有渲染代码——进安装包
 *   零代码        被 shipped 代码运行时引用、Rollup 也加载了，但整文件没渲染
 *                 出一行（纯 re-export 桶文件 / 只有类型的模块被无 type 写法
 *                 引用 / 导出全被摇掉且无副作用）
 *   仅类型        活代码只以类型身份引用（含传递闭包）——编译期要，不进包
 *   仅测试用      应用不引用；门禁测试运行时才用到
 *   仅测试类型    应用不引用；只有门禁测试以类型身份引用
 *   仅对照测试用  只有不在 vitest include 里的上游对照测试引用
 *   测试          *.test.*（门禁 / 非门禁）
 *   孤儿          谁都不引用 —— 应为 0，否则退出码 1
 *
 * 另附「在跑文件内部」的拆分：Rollup 的 removedExports 对应到源文件的顶层
 * 声明行数（被摇掉的导出）+ interface/type 声明行数（编译后不存在）。
 * 这是估算：只统计顶层导出声明本身的行（含其 JSDoc），被它们独占的局部
 * 辅助函数不计（偏少）；多声明语句只有全部导出名都被摇掉才算。
 *
 * 用法（仓库根，跑一次真实构建，不落盘，约 1–2 分钟）：
 *   node scripts/dead-code-report.mjs                 汇总
 *   node scripts/dead-code-report.mjs --list 桶名     列出某桶文件
 *   node scripts/dead-code-report.mjs --dump 文件     导出逐文件明细 JSON
 *   npm run deadcode
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { collectBuildGraph, normId } from './lib/build-graph.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(ROOT, 'src').replace(/\\/g, '/')
const toRel = (p) => normId(p).slice(SRC.length + 1)
const isTest = (p) => /\.test\.tsx?$/.test(p)
const isDts = (p) => /\.d\.ts$/.test(p)
const argv = process.argv.slice(2)
const argOf = (flag) => {
  const i = argv.indexOf(flag)
  return i >= 0 ? argv[i + 1] : null
}
const argList = argOf('--list')
const argDump = argOf('--dump')

// ── 1. 真实构建：Rollup 模块图 + 各 chunk 的渲染信息（子进程里跑，见 lib/build-graph.mjs）──
const rollup = await collectBuildGraph(ROOT)
const loaded = new Set([...rollup.info.keys()].filter((id) => id.startsWith(SRC + '/')).map(toRel))
const renderedSet = new Set([...rollup.rendered.keys()].filter((id) => id.startsWith(SRC + '/')).map(toRel))
const runtimeTargets = new Map() // 已加载文件 -> Rollup 记录的运行时导入目标（src 内相对路径）
for (const [id, info] of rollup.info) {
  if (!id.startsWith(SRC + '/')) continue
  const set = new Set()
  for (const t of [...info.imported, ...info.dynamic]) {
    const n = normId(t)
    if (n.startsWith(SRC + '/')) set.add(toRel(n))
  }
  runtimeTargets.set(toRel(id), set)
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
const gateTests = all.filter(isGateTest)
const otherTests = all.filter((p) => isTest(p) && !isGateTest(p))

// ── 3. 语法级引用图（TypeScript AST）──
const tryExt = (abs) => {
  const base = abs.replace(/\.(js|mjs)$/, '')
  for (const cand of [abs, base, base + '.ts', base + '.tsx', base + '/index.ts', base + '/index.tsx']) {
    if (existsSync(cand) && statSync(cand).isFile()) return cand.replace(/\\/g, '/')
  }
  return null
}
const resolve = (spec, fromAbs) => {
  let base = null
  if (spec.startsWith('.')) base = path.resolve(path.dirname(fromAbs), spec)
  else if (spec === '@hermes/plugin-sdk') base = SRC + '/sdk/index.ts'
  else if (spec === '@hermes/shared') base = SRC + '/shared/index.ts'
  else if (spec.startsWith('@hermes/shared/')) base = SRC + '/shared/' + spec.slice('@hermes/shared/'.length)
  else if (spec.startsWith('@/')) base = SRC + '/' + spec.slice(2)
  else if (spec === 'react-router') base = SRC + '/hermes-shim/react-router.ts'
  return base ? tryExt(base) : null
}
const sources = new Map()
const asts = new Map()
const refsCache = new Map()
/** @returns {{ target: string | null, typeOnly: boolean }[]} */
const refsOf = (p) => {
  if (refsCache.has(p)) return refsCache.get(p)
  const out = []
  sources.set(p, readFileSync(SRC + '/' + p, 'utf8'))
  if (/\.(ts|tsx)$/.test(p) && !isDts(p)) {
    const sf = ts.createSourceFile(p, sources.get(p), ts.ScriptTarget.Latest, true, p.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    asts.set(p, sf)
    const push = (specNode, typeOnly) => {
      if (!specNode || !ts.isStringLiteralLike(specNode)) return
      const t = resolve(specNode.text, SRC + '/' + p)
      out.push({ target: t && t.startsWith(SRC + '/') ? toRel(t) : null, typeOnly })
    }
    const visit = (node) => {
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause
        const bindings = clause?.namedBindings
        const typeOnly =
          clause?.isTypeOnly === true ||
          (clause !== undefined &&
            clause.name === undefined &&
            bindings !== undefined &&
            ts.isNamedImports(bindings) &&
            bindings.elements.length > 0 &&
            bindings.elements.every((e) => e.isTypeOnly))
        push(node.moduleSpecifier, typeOnly)
      } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
        const ec = node.exportClause
        const typeOnly =
          node.isTypeOnly || (ec !== undefined && ts.isNamedExports(ec) && ec.elements.length > 0 && ec.elements.every((e) => e.isTypeOnly))
        push(node.moduleSpecifier, typeOnly)
      } else if (ts.isImportTypeNode(node)) {
        push(ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined, true)
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length > 0 &&
        ts.isStringLiteralLike(node.arguments[0])
      ) {
        push(node.arguments[0], false)
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  refsCache.set(p, out)
  return out
}
const targets = (p, filter) => refsOf(p).filter(filter).map((r) => r.target)
const closure = (roots, children) => {
  const seen = new Set()
  const stack = [...roots]
  while (stack.length) {
    const p = stack.pop()
    if (seen.has(p)) continue
    seen.add(p)
    for (const t of children(p)) if (t !== null && !seen.has(t)) stack.push(t)
  }
  return seen
}
// 已加载文件：Rollup 记录的运行时目标之外的都是类型引用；未加载文件：按语法判断
const runtimeChildren = (u) =>
  loaded.has(u)
    ? [...(runtimeTargets.get(u) ?? [])]
    : targets(u, (r) => !r.typeOnly)
const compileChildren = (u) =>
  loaded.has(u)
    ? targets(u, (r) => r.target !== null && !(runtimeTargets.get(u) ?? new Set()).has(r.target))
    : targets(u, () => true)
const allChildren = (u) => [...new Set([...runtimeChildren(u), ...compileChildren(u)])]

// ── 4. 分桶 ──
const shipped = all.filter((p) => renderedSet.has(p))
// Rollup 只加载被（静态/动态）import 到的模块，已加载集即运行时可达集
const runtimeReach = new Set([...loaded].filter((p) => all.includes(p)))
const compileReach = closure(shipped, compileChildren)
const testRuntime = closure(gateTests, runtimeChildren)
const testAll = closure(gateTests, allChildren)
const otherAll = closure(otherTests, allChildren)
const claimed = new Set()
const inTree = (p) => all.includes(p) && !isTest(p) // 测试文件只落「测试」桶
const take = (files) => {
  const out = []
  for (const p of files) if (!claimed.has(p)) {
    claimed.add(p)
    out.push(p)
  }
  return out
}
const bucketFiles = {
  在跑: take(shipped),
  零代码: take([...runtimeReach].filter(inTree)),
  仅类型: take([...compileReach].filter(inTree)),
  仅测试用: take([...testRuntime].filter(inTree)),
  仅测试类型: take([...testAll].filter(inTree)),
  仅对照测试用: take([...otherAll].filter(inTree)),
  测试: take(all.filter(isTest)),
  孤儿: take(all),
}
const ambient = all.filter((p) => isDts(p) && bucketFiles.孤儿.includes(p))
bucketFiles.孤儿 = bucketFiles.孤儿.filter((p) => !isDts(p))
const sum = (a) => a.reduce((x, p) => x + (lineCount.get(p) ?? 0), 0)
const total = sum(all)
const isMirror = (p) => /^(hermes-mirror|hermes-shim|shared|sdk-upstream)\//.test(p)
const order = ['在跑', '零代码', '仅类型', '仅测试用', '仅测试类型', '仅对照测试用', '测试', '孤儿']
const pad = (s, n) => String(s).padEnd(n)

// ── 5. 在跑文件内部：被摇掉的导出 + 类型声明（估算）──
const lineSpan = (sf, node) => {
  const start = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line
  const end = sf.getLineAndCharacterOfPosition(node.getEnd()).line
  return end - start + 1
}
const exportNamesOf = (node) => {
  const names = new Set()
  const exported = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true
  if (exported) {
    const hasDefault = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) === true
    if (ts.isVariableStatement(node)) {
      for (const d of node.declarationList.declarations) if (ts.isIdentifier(d.name)) names.add(d.name.text)
    } else if (node.name && ts.isIdentifier(node.name)) names.add(node.name.text)
    if (hasDefault) names.add('default')
  }
  if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause) && !node.moduleSpecifier) {
    for (const e of node.exportClause.elements) names.add(e.name.text)
  }
  return names
}
const isTypeDecl = (node) => ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)
const shake = new Map() // p -> { typeLines, removedLines }
for (const p of shipped) {
  refsOf(p)
  const sf = asts.get(p)
  if (!sf) continue
  const info = rollup.rendered.get(SRC + '/' + p)
  const removed = new Set(info?.removedExports ?? [])
  const kept = new Set(info?.renderedExports ?? [])
  let typeLines = 0
  let removedLines = 0
  const byName = new Map() // 局部导出名 -> 语句
  for (const st of sf.statements) {
    const names = exportNamesOf(st)
    for (const n of names) if (!byName.has(n)) byName.set(n, st)
    if (names.size === 0 && isTypeDecl(st)) typeLines += lineSpan(sf, st) // 未导出的类型声明
  }
  for (const [name, st] of byName) {
    if (!removed.has(name)) continue
    if (isTypeDecl(st)) continue // 类型声明不归 Rollup 管，另计
    // 多导出名语句：全部被摇掉才算整条死
    const names = [...exportNamesOf(st)]
    if (names.some((n) => !removed.has(n))) continue
    removedLines += lineSpan(sf, st)
  }
  // 导出的类型声明
  for (const [name, st] of byName) if (isTypeDecl(st)) typeLines += lineSpan(sf, st)
  shake.set(p, { typeLines, removedLines, removed: removed.size, kept: kept.size, renderedLength: info?.renderedLength ?? 0 })
}

console.log(`src/ 共 ${all.length} 个源文件、${total.toLocaleString('en-US')} 行（ts/tsx/css）`)
console.log(`${pad('桶', 8)} ${'文件'.padStart(6)} ${'行数'.padStart(9)}  占比   其中镜像(hermes-mirror/shim/shared/sdk-upstream)`)
for (const name of order) {
  const files = bucketFiles[name]
  const n = sum(files)
  const m = files.filter(isMirror)
  console.log(
    `${pad(name, 8)} ${String(files.length).padStart(6)} ${n.toLocaleString('en-US').padStart(9)}  ${String(Math.round((n / total) * 100)).padStart(3)}%   ${m.length} 个 / ${sum(m).toLocaleString('en-US')} 行`,
  )
}
console.log(`       （另有 ambient .d.ts ${ambient.length} 个：${ambient.join(', ')}；门禁测试 ${gateTests.length} 个 / 非门禁（上游对照）测试 ${otherTests.length} 个）`)

const shippedTotal = sum(shipped)
let typeTotal = 0
let removedTotal = 0
for (const s of shake.values()) {
  typeTotal += s.typeLines
  removedTotal += s.removedLines
}
const pct = (n) => String(Math.round((n / shippedTotal) * 100)).padStart(3) + '%'
console.log(`\n在跑文件内部（估算，按顶层声明行）：`)
console.log(`  interface/type 声明（编译后不存在） ${typeTotal.toLocaleString('en-US').padStart(8)} 行  ${pct(typeTotal)}`)
console.log(`  被 Rollup 摇掉的导出声明             ${removedTotal.toLocaleString('en-US').padStart(8)} 行  ${pct(removedTotal)}`)
console.log(`  其余（进包的导出 + 局部辅助 + import/注释） ${(shippedTotal - typeTotal - removedTotal).toLocaleString('en-US').padStart(8)} 行  ${pct(shippedTotal - typeTotal - removedTotal)}`)

if (bucketFiles.孤儿.length) console.log(`\n孤儿文件：\n  ${bucketFiles.孤儿.join('\n  ')}`)
if (argList) {
  const hit = bucketFiles[argList]
  if (!hit) {
    console.error(`未知桶：${argList}（可选：${order.join(' / ')}）`)
    process.exit(2)
  }
  console.log(hit.map((p) => `${String(lineCount.get(p)).padStart(6)} ${p}`).join('\n'))
}
if (argDump) {
  const relList = (ids) => (ids ?? []).map(normId).filter((n) => n.startsWith(SRC + '/')).map(toRel).sort()
  writeFileSync(
    argDump,
    JSON.stringify(
      all.map((p) => {
        const info = rollup.info.get(SRC + '/' + p)
        const r = rollup.rendered.get(SRC + '/' + p)
        return {
          path: p,
          lines: lineCount.get(p),
          bucket: order.find((b) => bucketFiles[b].includes(p)),
          ...(shake.get(p) ?? {}),
          // Rollup 模块图（运行时，类型已擦除）：静态/动态导入目标与来源
          imported: info ? relList(info.imported) : undefined,
          dynamic: info ? relList(info.dynamic) : undefined,
          importers: info ? relList(info.importers) : undefined,
          dynamicImporters: info ? relList(info.dynamicImporters) : undefined,
          exports: info ? info.exports : undefined,
          renderedExports: r?.renderedExports,
          removedExports: r?.removedExports,
        }
      }),
    ),
  )
}
process.exit(bucketFiles.孤儿.length ? 1 : 0)
