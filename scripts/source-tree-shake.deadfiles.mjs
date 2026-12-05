/**
 * ③ deadfiles：三种构建里都没有渲染代码的源文件 → `.d.ts` 或删除。
 * 由 source-tree-shake.mjs 调用（不是独立入口）。
 *
 * 判定能不能转声明只看一件事实：**除了同样要转的文件，还有谁在运行时引用它**。
 * 一个以值形式（非 `import type`）引用 T 的文件如果会留在树里，T 就必须留作源码
 * （esbuild 会保留那条 import，构建得解析得到）。引用形式：
 *   import … from / export … from / 动态 import() / vi.mock()  —— 类型写法不算。
 * 会留在树里的引用方 = 任一构建里有渲染代码的文件、门禁测试、以及被它们间接钉住
 * 的 dead 文件（不动点）。不在门禁里的上游对照测试若值引用可转文件，连测试一起删。
 *
 * 能转的文件走 tsc 的 emitDeclarationOnly 整程序一次：把它的 .d.ts 写到同目录、
 * 删源文件；没有任何剩余文件引用的直接删；最后清掉无引用的生成声明。
 * 转之前和之后各有一次 tsc 复核（出错则全部还原）。
 */
import os from 'node:os'
import path from 'node:path'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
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
const printDiags = (log, diags, n = 25) => {
  for (const d of diags.slice(0, n)) log(`     ${d.file}:${d.line}:${d.col} TS${d.code} ${d.message.slice(0, 220)}`)
}

export async function deadfiles({ ROOT, state, DRY, log, read, write, isTest, isGateTest, listSources, tripleGraph, lineCount }) {
  const WORK = process.env.MIRACH_STS_WORK ?? path.join(os.tmpdir(), 'mirach-source-tree-shake')
  const g = await tripleGraph()
  const absOf = (f) => path.join(ROOT, f).replace(/\\/g, '/')
  const live = (f) => [g.prod, g.dev, g.probe].some((x) => x.rendered.has(absOf(f)))
  const sources = listSources()
  const dead = sources.filter((f) => !isTest(f) && !live(f))
  const deadSet = new Set(dead.map(keyOf))
  log(`  ③ 三种构建都没有渲染代码的源文件：${dead.length} 个 / ${dead.reduce((n, f) => n + lineCount(read(f)), 0).toLocaleString('en-US')} 行`)
  const { options } = loadTsconfig(ROOT)
  const resolveTo = (specNode, fromFile) => {
    const r = ts.resolveModuleName(specNode.text, path.join(ROOT, fromFile), options, ts.sys).resolvedModule // 第二参是所在文件，不是目录
    return r ? path.relative(ROOT, r.resolvedFileName).replace(/\\/g, '/') : null
  }
  const sfCache = new Map()
  const sfOf = (f) => {
    if (!sfCache.has(f))
      sfCache.set(f, ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, f.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS))
    return sfCache.get(f)
  }

  // ── 值引用图（pin）：谁以运行时形式引用 T ──
  const pins = new Map() // targetKey -> Set<importerFile>
  const pin = (specNode, fromFile) => {
    const t = resolveTo(specNode, fromFile)
    if (!t || !deadSet.has(keyOf(t))) return
    if (!pins.has(keyOf(t))) pins.set(keyOf(t), new Set())
    pins.get(keyOf(t)).add(fromFile)
  }
  // 测试自己的值引用（门禁测试保留 → 目标也保留；非门禁测试删掉 → 不再 pin）
  const testValueTargets = new Map()
  for (const f of sources.filter(isTest)) {
    const set = new Set()
    const sf = sfOf(f)
    for (const st of sf.statements) {
      if (ts.isImportDeclaration(st) && !isTypeOnlyImport(st)) {
        const t = resolveTo(st.moduleSpecifier, f)
        if (t && deadSet.has(keyOf(t))) set.add(t)
      }
    }
    const visit = (node) => {
      let spec = null
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length > 0 && ts.isStringLiteralLike(node.arguments[0]))
        spec = node.arguments[0]
      else if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ['mock', 'doMock', 'importActual', 'importMock'].includes(node.expression.name.text) &&
        node.arguments.length > 0 &&
        ts.isStringLiteralLike(node.arguments[0])
      )
        spec = node.arguments[0]
      if (spec) {
        const t = resolveTo(spec, f)
        if (t && deadSet.has(keyOf(t))) set.add(t)
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
    if (set.size) testValueTargets.set(f, set)
  }
  const gatePinned = new Set()
  for (const [f, set] of testValueTargets) if (isGateTest(f)) for (const t of set) gatePinned.add(t)
  const dropTests = [...testValueTargets].filter(([f, set]) => !isGateTest(f) && [...set].some((t) => !gatePinned.has(t))).map(([f]) => f)
  // 非测试源的 pin（值 import / 值再导出 / 动态 import / vi.mock）
  for (const f of sources) {
    if (isTest(f)) continue
    const sf = sfOf(f)
    for (const st of sf.statements) {
      if (ts.isImportDeclaration(st)) {
        if (!isTypeOnlyImport(st)) pin(st.moduleSpecifier, f)
      } else if (ts.isExportDeclaration(st) && st.moduleSpecifier && !st.isTypeOnly) {
        pin(st.moduleSpecifier, f)
      }
    }
    const visit = (node) => {
      let spec = null
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length > 0 && ts.isStringLiteralLike(node.arguments[0]))
        spec = node.arguments[0]
      else if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ['mock', 'doMock', 'importActual', 'importMock'].includes(node.expression.name.text) &&
        node.arguments.length > 0 &&
        ts.isStringLiteralLike(node.arguments[0])
      )
        spec = node.arguments[0]
      if (spec) pin(spec, f)
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }

  // ── 不动点：引用方会留在树里 → 目标也留 ──
  const convertible = new Set(dead)
  for (const f of dropTests) convertible.delete(f)
  for (const t of gatePinned) convertible.delete(t) // 门禁测试在运行时值引用 → 必须留源码
  for (let changed = true; changed; ) {
    changed = false
    for (const f of [...convertible]) {
      const importers = pins.get(keyOf(f)) ?? new Set()
      for (const u of importers) {
        if (convertible.has(u) || dropTests.includes(u)) continue // 引用方自己也会转/会删
        convertible.delete(f)
        changed = true
        break
      }
    }
  }
  // gatePinned 的已因「测试不转」自然留在上面；这里只做自检
  log(
    `  ③ 保留源码 ${dead.length - convertible.size} 个（值引用方会留在树里）；可转声明 ${convertible.size} 个；要删的非门禁对照测试 ${dropTests.length} 个`,
  )
  for (const f of dropTests) log(`     删除对照测试 ${f}`)
  if (DRY) return

  const dropSizes = dropTests.map((f) => lineCount(read(f)))
  for (const f of dropTests) rmSync(path.join(ROOT, f))

  // ── 生成声明 ──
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
  // 只有声明生成自身的错误（4xxx）说明这个文件没法变 .d.ts；普通语义错误不影响别的文件出声明
  for (const d of ts.getPreEmitDiagnostics(program).concat(result.diagnostics ?? []))
    if (d.file && d.code >= 4000 && d.code < 5000) emitErrors.add(path.relative(ROOT, d.file.fileName).replace(/\\/g, '/'))
  const dtsOf = (f) => `${outDir.replace(/\\/g, '/')}/${f.replace(/^src\//, '').replace(/\.(ts|tsx)$/, '.d.ts')}`

  const converted = []
  let delCount = dropTests.length
  let delLines = dropSizes.reduce((n, x) => n + x, 0)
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
    converted.push({ from: f, to: target, srcLines, dtsLines: lineCount(HEADER + data), data })
  }

  // 没有任何剩余文件引用的生成声明直接删（闭包到不动点：含其它生成声明之间的引用）
  const generated = new Set(converted.map((c) => c.to))
  const referencedBy = (() => {
    const refsOfFile = (f) => {
      const sf = sfOf(f)
      const out = []
      for (const st of sf.statements) {
        if (ts.isImportDeclaration(st) || (ts.isExportDeclaration(st) && st.moduleSpecifier)) {
          const t = resolveTo(st.moduleSpecifier, f)
          if (t) out.push(t)
        }
      }
      const visit = (node) => {
        if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteralLike(node.argument.literal)) {
          const t = resolveTo(node.argument.literal, f)
          if (t) out.push(t)
        }
        ts.forEachChild(node, visit)
      }
      visit(sf)
      return out
    }
    return refsOfFile
  })()
  for (const c of converted) write(c.to, HEADER + c.data)
  sfCache.clear()
  for (let removed = true; removed; ) {
    removed = false
    const reached = new Set()
    const stack = sources.filter((f) => !generated.has(f) && !convertible.has(f) && !dropTests.includes(f))
    const seen = new Set()
    while (stack.length) {
      const f = stack.pop()
      if (seen.has(f) || !existsSync(path.join(ROOT, f))) continue
      seen.add(f)
      for (const t of referencedBy(f)) {
        if (generated.has(t) && !reached.has(t)) {
          reached.add(t)
          stack.push(t)
        }
      }
    }
    for (const t of generated) {
      if (reached.has(t)) continue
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
  log(
    `  ③ 转声明 ${converted.length} 个（源 ${converted.reduce((n, c) => n + c.srcLines, 0).toLocaleString('en-US')} 行 → 声明 ${converted.reduce((n, c) => n + c.dtsLines, 0).toLocaleString('en-US')} 行）；直接删 ${delCount} 个 / ${delLines.toLocaleString('en-US')} 行；声明生成失败留源码 ${kept} 个${kept ? '：' + [...emitErrors].slice(0, 8).join(', ') : ''}`,
  )

  const { diagnostics } = typeCheck(ROOT)
  if (diagnostics.length) {
    log(`  ✗ 转换后 tsc 报 ${diagnostics.length} 条：`)
    printDiags(log, diagnostics)
    throw new Error('tsc 错误')
  }
  state.deadfiles = { converted: converted.map((c) => c.from), deleted: delCount }
}
