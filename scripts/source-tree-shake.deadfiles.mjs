/**
 * ③ deadfiles：三种构建里都没有渲染代码的源文件 → `.d.ts` 或删除。
 * 由 source-tree-shake.mjs 调用（不是独立入口）。
 *
 *   dead       = prod / dev / probe 三种构建的 chunk.modules 里都没有它（非测试 .ts/.tsx）
 *   pass-thru   = dead 但自己有值形式的 `export … from` 指向活模块或 npm 包（转手壳，
 *                如 lib/haptics.ts → hermes-shim/lib/haptics、shared/index.ts 桶文件）
 *                ——保留，不能变 .d.ts
 *   其余 dead 文件：
 *     a. 别处指向它的值形式 import / 再导出改成类型形式（import type /
 *        `export type … from`）——否则 esbuild 仍会留下运行时 import，构建解析不到
 *     b. tsc 复核 0 错（出错则全部还原）
 *     c. 整个程序 emitDeclarationOnly 一次，取它的 .d.ts 写到同目录，删源文件；
 *        最后清掉没有任何剩余文件（含其它生成声明）引用的生成声明
 */
import os from 'node:os'
import path from 'node:path'
import { rmSync, writeFileSync } from 'node:fs'
import ts from 'typescript'
import { loadTsconfig, typeCheck } from './lib/typecheck.mjs'

const HEADER = `/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
`

const keyOf = (p) => p.replace(/\.(ts|tsx)$/, '')
const isTypeOnlyImport = (st) => {
  const c = st.importClause
  if (!c) return false // 副作用 import
  if (c.isTypeOnly) return true
  if (c.name) return false
  const b = c.namedBindings
  return b !== undefined && ts.isNamedImports(b) && b.elements.length > 0 && b.elements.every((e) => e.isTypeOnly)
}
const namedText = (elements) =>
  elements.map((e) => (e.propertyName ? `${e.propertyName.text} as ${e.name.text}` : e.name.text)).join(', ')
const typeImportText = (st, sf) => {
  const c = st.importClause
  const spec = st.moduleSpecifier.getText(sf)
  const out = []
  if (c.name) out.push(`import type ${c.name.text} from ${spec}`)
  if (c.namedBindings) {
    if (ts.isNamespaceImport(c.namedBindings)) out.push(`import type * as ${c.namedBindings.name.text} from ${spec}`)
    else if (c.namedBindings.elements.length) out.push(`import type { ${namedText(c.namedBindings.elements)} } from ${spec}`)
  }
  return out.join('\n')
}
const typeExportText = (st, sf) => {
  const spec = st.moduleSpecifier.getText(sf)
  const ec = st.exportClause
  if (!ec) return `export type * from ${spec}`
  if (ts.isNamespaceExport(ec)) return `export type * as ${ec.name.text} from ${spec}`
  return ec.elements.length ? `export type { ${namedText(ec.elements)} } from ${spec}` : ''
}
const printDiags = (log, diags, n = 25) => {
  for (const d of diags.slice(0, n)) log(`     ${d.file}:${d.line}:${d.col} TS${d.code} ${d.message.slice(0, 220)}`)
}

export async function deadfiles({ ROOT, state, DRY, log, read, write, isTest, isSource, listSources, tripleGraph, lineCount }) {
  const WORK = process.env.MIRACH_STS_WORK ?? path.join(os.tmpdir(), 'mirach-source-tree-shake')
  const g = await tripleGraph()
  const absOf = (f) => path.join(ROOT, f).replace(/\\/g, '/')
  const live = (f) => [g.prod, g.dev, g.probe].some((x) => x.rendered.has(absOf(f)))
  const sources = listSources()
  const dead = sources.filter((f) => !isTest(f) && !live(f))
  log(`  ③ 三种构建都没有渲染代码的源文件：${dead.length} 个 / ${dead.reduce((n, f) => n + lineCount(read(f)), 0).toLocaleString('en-US')} 行`)

  const { options } = loadTsconfig(ROOT)
  const resolveTo = (specNode, fromFile) => {
    const r = ts.resolveModuleName(specNode.text, path.dirname(path.join(ROOT, fromFile)), options, ts.sys).resolvedModule
    return r ? path.relative(ROOT, r.resolvedFileName).replace(/\\/g, '/') : null
  }
  const sfCache = new Map()
  const sfOf = (f) => {
    if (!sfCache.has(f))
      sfCache.set(f, ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, f.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS))
    return sfCache.get(f)
  }

  // ── pass-thru：再导出到活模块 / npm 包的转手壳，保留 ──
  const reexports = new Map()
  for (const f of sources) {
    const list = []
    for (const st of sfOf(f).statements) {
      if (ts.isExportDeclaration(st) && st.moduleSpecifier && ts.isStringLiteralLike(st.moduleSpecifier) && !st.isTypeOnly) {
        list.push(resolveTo(st.moduleSpecifier, f)) // null = npm 包再导出，视为活
      }
    }
    reexports.set(f, list)
  }
  const feedsLive = new Set()
  for (let grew = true; grew; ) {
    grew = false
    for (const f of dead) {
      if (feedsLive.has(f)) continue
      if ((reexports.get(f) ?? []).some((t) => t === null || live(t) || feedsLive.has(t) || !isSource(t))) {
        feedsLive.add(f)
        grew = true
      }
    }
  }
  const convertible = dead.filter((f) => !feedsLive.has(f))
  const convKeys = new Set(convertible.map(keyOf))
  log(`  ③ 其中转手壳（保留）：${feedsLive.size} 个；可转声明：${convertible.length} 个`)

  // ── a. 指向可转文件的值形式 import / 再导出 → 类型形式；同时统计引用 ──
  const edits = new Map()
  const refs = new Map()
  const manual = []
  const bump = (k, f) => {
    if (!refs.has(k)) refs.set(k, new Set())
    refs.get(k).add(f)
  }
  const addEdit = (f, e) => {
    if (!edits.has(f)) edits.set(f, [])
    edits.get(f).push(e)
  }
  const stmtRange = (sf, text, st) => {
    const idx = sf.statements.indexOf(st)
    const prev = idx > 0 ? sf.statements[idx - 1] : undefined
    let end = st.getEnd()
    const m = /^(\r?\n)+/.exec(text.slice(end))
    if (m) end += m[0].length
    return { start: prev ? prev.getEnd() : st.getStart(sf), end, replacement: prev ? '\n' : '' }
  }
  for (const f of sources) {
    const sf = sfOf(f)
    const text = read(f)
    const selfConvertible = convKeys.has(keyOf(f))
    for (const st of sf.statements) {
      let target = null
      if (ts.isImportDeclaration(st)) target = resolveTo(st.moduleSpecifier, f)
      else if (ts.isExportDeclaration(st) && st.moduleSpecifier && ts.isStringLiteralLike(st.moduleSpecifier)) target = resolveTo(st.moduleSpecifier, f)
      if (!target || !convKeys.has(keyOf(target))) continue
      bump(keyOf(target), f)
      const typeOnly = ts.isImportDeclaration(st) ? isTypeOnlyImport(st) : st.isTypeOnly
      if (typeOnly || selfConvertible) continue // 自己也要变声明，不值得改
      if (isTest(f)) {
        manual.push(`${f} 值引用 ${keyOf(target)}`)
        continue
      }
      if (ts.isImportDeclaration(st)) {
        if (!st.importClause) addEdit(f, stmtRange(sf, text, st)) // 副作用 import：删
        else addEdit(f, { start: st.getStart(sf), end: st.getEnd(), replacement: typeImportText(st, sf) })
      } else {
        addEdit(f, { start: st.getStart(sf), end: st.getEnd(), replacement: typeExportText(st, sf) })
      }
    }
    const visit = (node) => {
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length > 0 && ts.isStringLiteralLike(node.arguments[0])) {
        const t = resolveTo(node.arguments[0], f)
        if (t && convKeys.has(keyOf(t))) manual.push(`${f} 动态 import ${node.arguments[0].text}`)
      }
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.arguments.length > 0 && ts.isStringLiteralLike(node.arguments[0])) {
        const name = node.expression.name.text
        if (name === 'mock' || name === 'doMock' || name === 'importActual' || name === 'importMock') {
          const t = resolveTo(node.arguments[0], f)
          if (t && convKeys.has(keyOf(t))) manual.push(`${f} vi.${name}(${node.arguments[0].text})`)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  log(`  ③ 需改成类型形式的引用点：${[...edits.values()].reduce((n, a) => n + a.length, 0)} 处 / ${edits.size} 个文件；需人工处理：${manual.length}`)
  for (const m of manual.slice(0, 20)) log(`     ! ${m}`)
  if (manual.length) throw new Error('存在无法自动改写的运行时引用（见上）')
  if (DRY) return

  const orig = new Map([...edits.keys()].map((f) => [f, read(f)]))
  for (const [f, list] of edits) {
    let text = orig.get(f)
    for (const e of [...list].sort((a, b) => b.start - a.start)) text = text.slice(0, e.start) + e.replacement + text.slice(e.end)
    write(f, text)
  }
  sfCache.clear()
  let { diagnostics } = typeCheck(ROOT)
  if (diagnostics.length) {
    for (const [f, text] of orig) write(f, text)
    log(`  ✗ 改成类型形式后 tsc 报 ${diagnostics.length} 条，已全部还原：`)
    printDiags(log, diagnostics)
    throw new Error('tsc 错误')
  }

  // ── c. 生成声明 ──
  const parsed = loadTsconfig(ROOT)
  const outDir = path.join(WORK, 'dts')
  rmSync(outDir, { recursive: true, force: true })
  const emitOptions = {
    ...parsed.options,
    noEmit: false,
    declaration: true,
    emitDeclarationOnly: true,
    declarationMap: false,
    inlineSourceMap: false,
    sourceMap: false,
    outDir,
    rootDir: path.join(ROOT, 'src'),
  }
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: emitOptions, host: ts.createCompilerHost(emitOptions) })
  const emitted = new Map()
  const result = program.emit(undefined, (fileName, data) => emitted.set(fileName.replace(/\\/g, '/'), data), undefined, true)
  const emitErrors = new Set()
  for (const d of ts.getPreEmitDiagnostics(program).concat(result.diagnostics ?? []))
    if (d.file) emitErrors.add(path.relative(ROOT, d.file.fileName).replace(/\\/g, '/'))
  const dtsOf = (f) => `${outDir}/${f.replace(/^src\//, '').replace(/\.(ts|tsx)$/, '.d.ts')}`

  const converted = []
  let delCount = 0
  let delLines = 0
  let kept = 0
  for (const f of convertible) {
    const srcLines = lineCount(read(f))
    const data = emitted.get(dtsOf(f))
    if (emitErrors.has(f) || data === undefined) {
      kept++
      continue
    }
    const target = f.replace(/\.(ts|tsx)$/, '.d.ts')
    rmSync(path.join(ROOT, f))
    if ((refs.get(keyOf(f))?.size ?? 0) === 0) {
      delCount++
      delLines += srcLines
      continue
    }
    write(target, HEADER + data)
    converted.push({ from: f, to: target, srcLines, dtsLines: lineCount(HEADER + data) })
  }
  log(`  ③ 已转换 ${converted.length} 个（源 ${converted.reduce((n, c) => n + c.srcLines, 0)} 行 → 声明 ${converted.reduce((n, c) => n + c.dtsLines, 0)} 行）；无引用直接删 ${delCount} 个 / ${delLines} 行；声明生成失败保留源码 ${kept} 个${kept ? '：' + [...emitErrors].slice(0, 8).join(', ') : ''}`)

  // ── 清掉没有任何剩余文件引用的生成声明（闭包到不动点）──
  const generated = new Set(converted.map((c) => c.to))
  for (let removed = true; removed; ) {
    removed = false
    const reached = new Set()
    const stack = sources.filter((f) => !generated.has(f) && !convKeys.has(keyOf(f)))
    const seen = new Set()
    while (stack.length) {
      const f = stack.pop()
      if (seen.has(f)) continue
      seen.add(f)
      let sf
      try {
        sf = sfOf(f)
      } catch {
        continue
      }
      const targets = []
      for (const st of sf.statements) {
        if (ts.isImportDeclaration(st) || (ts.isExportDeclaration(st) && st.moduleSpecifier)) {
          const t = resolveTo(st.moduleSpecifier, f)
          if (t) targets.push(t)
        }
      }
      const visit = (node) => {
        if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteralLike(node.argument.literal)) {
          const t = resolveTo(node.argument.literal, f)
          if (t) targets.push(t)
        }
        ts.forEachChild(node, visit)
      }
      visit(sf)
      for (const t of targets) {
        if (generated.has(t) && !reached.has(t)) {
          reached.add(t)
          stack.push(t)
        }
      }
    }
    for (const t of generated) {
      if (!reached.has(t)) {
        rmSync(path.join(ROOT, t))
        generated.delete(t)
        const c = converted.find((x) => x.to === t)
        if (c) {
          delCount++
          delLines += c.srcLines
          converted.splice(converted.indexOf(c), 1)
        }
        removed = true
      }
    }
    sfCache.clear()
  }
  log(`  ③ 清理无引用声明后：保留声明 ${generated.size} 个；共删除 ${delCount} 个文件 / ${delLines} 行源码`)

  diagnostics = typeCheck(ROOT).diagnostics
  if (diagnostics.length) {
    log(`  ✗ 转换后 tsc 报 ${diagnostics.length} 条：`)
    printDiags(log, diagnostics)
    throw new Error('tsc 错误')
  }
  state.deadfiles = { converted: converted.map((c) => c.from), deleted: delCount }
}
