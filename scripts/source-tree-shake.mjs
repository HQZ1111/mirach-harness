#!/usr/bin/env node
/**
 * 源码级摇树（2026-12-05）：把打包器证明「运行时用不到」的代码从源码里删掉。
 *
 * 依据只有一个：真实构建。Rollup 对每个模块给出 removedExports（导出了但产物里
 * 一行都没渲染）。为了不误删只在某些构建形态下才活的代码，同一个名字必须在
 * **三种构建**里都被摇掉才算死：
 *   prod   正常产品构建
 *   dev    mode=development（import.meta.env.DEV / NODE_ENV !== 'production' 分支为真）
 *   probe  VITE_PERF_PROBE=1（性能探针分支为真）
 *
 * 步骤（`all` = ①②循环到不动点，再 ③；每步也可单独跑）：
 *   exports   ① 删三种构建都未渲染的导出声明。删完跑 tsc：被别处引用的名字回滚——
 *               测试引用 → 永久保留（记进 state.protect）；活代码引用 → 本轮保留；
 *               本文件内局部引用 → 只去掉 export 保留声明（与 Rollup 产物一致）。
 *   locals    ② 删 tsc（noUnusedLocals）证明「从未被读取」的顶层局部声明与未用
 *               导入。带副作用的初始化（调用/new/await/赋值）不删。
 *   deadfiles ③ 三种构建里都没有渲染代码的文件：先把它上面的 import/再导出改成
 *               类型形式（import type / export type … from），再用 tsc 生成的
 *               `.d.ts` 替换源文件；没有任何引用的直接删。
 *   verify    tsc 0 错 + 产品构建产物逐文件 sha256 与基线一致 + 统计。
 *
 * 用法（仓库根；先 `git status` 干净，出问题 `git checkout -- src` 重来）：
 *   node scripts/source-tree-shake.mjs exports [--dry]
 *   node scripts/source-tree-shake.mjs locals
 *   node scripts/source-tree-shake.mjs deadfiles [--dry]
 *   node scripts/source-tree-shake.mjs all
 *   node scripts/source-tree-shake.mjs verify
 * 状态文件在 %TEMP%/mirach-source-tree-shake/state.json（protect 名单 + 产物基线）。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { collectBuildGraph } from './lib/build-graph.mjs'
import { loadTsconfig, typeCheck } from './lib/typecheck.mjs'
import { loadGateTestMatcher } from './lib/vitest-include.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const gateTestMatcher = loadGateTestMatcher(ROOT)
const WORK = process.env.MIRACH_STS_WORK ?? path.join(os.tmpdir(), 'mirach-source-tree-shake')
mkdirSync(WORK, { recursive: true })
const STATE_FILE = path.join(WORK, 'state.json')
const RESUME_FILE = path.join(WORK, 'resume.json')
const argv = process.argv.slice(2)
const command = argv.find((a) => !a.startsWith('--')) ?? 'all'
const DRY = argv.includes('--dry')
const onlyAt = argv.indexOf('--only')
const ONLY = onlyAt >= 0 ? argv[onlyAt + 1] : null
const log = (...a) => console.log(...a)

const isTest = (p) => /\.test\.tsx?$/.test(p)
const isGateTest = (p) => isTest(p) && gateTestMatcher(p)
const isSource = (p) => /^src\/.*\.(ts|tsx)$/.test(p) && !/\.d\.ts$/.test(p)
const extless = (p) => p.replace(/\.(ts|tsx)$/, '')
const abs = (p) => path.join(ROOT, p)
const read = (p) => readFileSync(abs(p), 'utf8')
const write = (p, s) => writeFileSync(abs(p), s)
const lineCount = (s) => s.split('\n').length
const parse = (file, text) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
// 从后往前应用；相邻语句的删除区间会在「上一条结尾 ~ 换行」处重叠，后一条的终点
// 截到前一条的起点（v1 没截，连删三条各多吃 2 个换行，把后面的 `export` 切成 `port`）
const applyEdits = (text, edits) => {
  let out = text
  let cursor = Infinity
  for (const e of [...edits].sort((a, b) => b.start - a.start)) {
    const end = Math.min(e.end, cursor)
    if (end < e.start) continue
    out = out.slice(0, e.start) + (e.replacement ?? '') + out.slice(end)
    cursor = e.start
  }
  return out
}
const walk = (dir, out = []) => {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = dir + '/' + ent.name
    if (ent.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}
const listSources = () =>
  walk(path.join(ROOT, 'src').replace(/\\/g, '/'))
    .map((p) => path.relative(ROOT, p).replace(/\\/g, '/'))
    .filter(isSource)
const srcLines = () =>
  walk(path.join(ROOT, 'src').replace(/\\/g, '/'))
    .filter((p) => /\.(ts|tsx|css)$/.test(p))
    .reduce((n, p) => n + lineCount(readFileSync(p, 'utf8')), 0)

const loadState = () => {
  const base = { protect: {}, unexport: {}, localSkip: {}, pruned: {}, baseline: null }
  return existsSync(STATE_FILE) ? { ...base, ...JSON.parse(readFileSync(STATE_FILE, 'utf8')) } : base
}
const saveState = (state) => writeFileSync(STATE_FILE, JSON.stringify(state, null, 1))
const state = loadState()

// 单次进程内的上下文：本轮各文件的原文、已删名字、临时保护
const ctx = {
  orig: new Map(), // file → 本轮 exports 步骤开始时的原文
  removedByFile: new Map(), // file → Set<导出名>（三种构建都未渲染）
  deleted: new Map(), // file → Set<已删导出名>
  alias: new Map(), // file → Map<本地名, 导出名>
  refProtect: new Map(), // file → Set<被活代码引用、本轮保留的导出名>
  localOrig: new Map(), // file → locals 步骤改动前的原文
}
const protectFor = (file) =>
  new Set([...Object.keys(state.protect[file] ?? {}), ...(ctx.refProtect.get(file) ?? [])])
const unexportFor = (file) => new Set(state.unexport[file] ?? [])

// ── 三种构建 ──
async function tripleGraph() {
  const t0 = Date.now()
  const prod = await collectBuildGraph(ROOT)
  const dev = await collectBuildGraph(ROOT, { mode: 'development' })
  const probe = await collectBuildGraph(ROOT, { env: { VITE_PERF_PROBE: '1' } })
  log(`  三种构建完成（${Math.round((Date.now() - t0) / 1000)}s）`)
  return { prod, dev, probe }
}
const fileOf = (id) => path.relative(ROOT, id).replace(/\\/g, '/')
/** 三种构建里都被摇掉的导出名；模块在 prod 里没有被摇的导出时返回 null。 */
const removedEverywhere = (g, id) => {
  const r = g.prod.rendered.get(id)
  if (!r || !(r.removedExports ?? []).length) return null
  const others = [g.dev.rendered.get(id), g.probe.rendered.get(id)]
  return r.removedExports.filter((n) => others.every((o) => !o || (o.removedExports ?? []).includes(n)))
}

// ── 语句编辑 ──
// 工作树里 LF / CRLF 并存（autocrlf=true 下由工具写入的文件是 LF）：插入的换行跟随原文件
const eolOf = (text) => (text.includes('\r\n') ? '\r\n' : '\n')
const removeRange = (sf, text, st, idx) => {
  const prev = idx > 0 ? sf.statements[idx - 1] : undefined
  // 首条语句只删语句本身（保住文件头注释）；其后从上一条结尾开始删，连前导注释一起
  const start = prev ? prev.getEnd() : st.getStart(sf)
  let end = st.getEnd()
  const m = /^(\r?\n)+/.exec(text.slice(end))
  if (m) end += m[0].length
  return { start, end, replacement: prev ? eolOf(text) : '' }
}
const removeRangeFor = (sf, text, st) => {
  const idx = sf.statements.indexOf(st)
  return idx < 0 ? null : removeRange(sf, text, st, idx)
}
const renderVariable = (st, keep, sf) => {
  const head = st.getText(sf).slice(0, st.declarationList.declarations[0].getStart(sf) - st.getStart(sf))
  return head + keep.map((d) => d.getText(sf)).join(', ')
}
const renderExportList = (st, keep, sf) => {
  const from = st.moduleSpecifier ? ` from ${st.moduleSpecifier.getText(sf)}` : ''
  const items = keep.map((e) => e.getText(sf))
  const kw = st.isTypeOnly ? 'type ' : ''
  if (!st.getText(sf).includes('\n')) return `export ${kw}{ ${items.join(', ')} }${from}`
  const eol = eolOf(sf.text)
  return `export ${kw}{${eol}  ${items.join(`,${eol}  `)},${eol}}${from}`
}
const renderImport = (st, sf, { keepDefault, keepNs, keepNamed }) => {
  const c = st.importClause
  const from = ` from ${st.moduleSpecifier.getText(sf)}`
  const kw = c.isTypeOnly ? 'type ' : ''
  const head = [c.name && keepDefault ? c.name.text : null, keepNs ? `* as ${c.namedBindings.name.text}` : null].filter(Boolean)
  const named = keepNamed.map((e) => e.getText(sf))
  // 原本就是多行写法的命名导入保持多行（别把一行拉到一两百字符）
  if (named.length && st.getText(sf).includes('\n')) {
    const eol = eolOf(sf.text)
    return `import ${kw}${head.length ? head.join(', ') + ', ' : ''}{${eol}  ${named.join(`,${eol}  `)},${eol}}${from}`
  }
  if (named.length) head.push(`{ ${named.join(', ')} }`)
  return `import ${kw}${head.join(', ')}${from}`
}
const hasDeclare = (node) =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)
/** 去掉 export / default 修饰符，声明本身保留。 */
const unexportEdit = (sf, st) => {
  const all = ts.getModifiers(st) ?? []
  const keep = all.filter((m) => m.kind !== ts.SyntaxKind.ExportKeyword && m.kind !== ts.SyntaxKind.DefaultKeyword)
  const start = st.getStart(sf)
  let end = all[all.length - 1].getEnd()
  if (!keep.length) {
    const m = /^\s+/.exec(st.getText(sf).slice(end - start))
    if (m) end += m[0].length
    return { start, end, replacement: '' }
  }
  return { start, end, replacement: keep.map((m) => m.getText(sf)).join(' ') + ' ' }
}

/**
 * ①的规划：对单个文件决定删哪些导出。
 * @returns {{ text: string, names: string[], alias: Map<string,string>, edits: number }}
 */
const planExports = (file, text, removed, protect, unexport, recordPrune) => {
  const sf = parse(file, text)
  const edits = []
  const names = []
  const alias = new Map()
  const removeStmt = (st, idx) => edits.push(removeRange(sf, text, st, idx))
  sf.statements.forEach((st, idx) => {
    if (ts.isExportAssignment(st)) {
      if (removed.has('default') && !protect.has('default')) {
        removeStmt(st, idx)
        names.push('default')
      }
      return
    }
    if (ts.isExportDeclaration(st)) {
      if (st.isTypeOnly || !st.exportClause || !ts.isNamedExports(st.exportClause)) return
      const keep = []
      const drop = []
      for (const e of st.exportClause.elements) {
        if (removed.has(e.name.text) && !protect.has(e.name.text)) drop.push(e)
        else keep.push(e)
      }
      if (!drop.length) return
      for (const e of drop) {
        names.push(e.name.text)
        // 记下再导出映射：之后若有引用方要这个名字，靠记录溯源并还原这一项
        if (st.moduleSpecifier && recordPrune) {
          const target = resolveSpec(st.moduleSpecifier.text, file)
          recordPrune(file, {
            name: e.name.text,
            local: e.propertyName?.text ?? e.name.text,
            spec: st.moduleSpecifier.getText(sf),
        specRaw: st.moduleSpecifier.text,
            specRaw: st.moduleSpecifier.text,
            target: target ? extless(target) : null,
            text: e.getText(sf),
          })
        }
      }
      if (keep.length) edits.push({ start: st.getStart(sf), end: st.getEnd(), replacement: renderExportList(st, keep, sf) })
      else removeStmt(st, idx)
      return
    }
    const mods = ts.canHaveModifiers(st) ? ts.getModifiers(st) : undefined
    if (!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return
    if (ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st)) return // 类型声明不归 Rollup 管
    const isDefault = mods.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
    const declNames = ts.isVariableStatement(st)
      ? st.declarationList.declarations.filter((d) => ts.isIdentifier(d.name)).map((d) => d.name.text)
      : st.name && ts.isIdentifier(st.name)
        ? [st.name.text]
        : []
    const exportNames = isDefault ? ['default'] : declNames
    if (exportNames.some((n) => protect.has(n))) return
    // 有本地引用的名字：只去 export，声明留下（= Rollup 产物形态）
    const keepLocal = unexport.has(isDefault ? 'default' : declNames[0])
    const unexportable = declNames.length > 0 && (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isEnumDeclaration(st) || ts.isVariableStatement(st))
    if (keepLocal && unexportable) {
      edits.push(unexportEdit(sf, st))
      for (const n of exportNames) names.push(n)
      if (isDefault) alias.set(declNames[0], 'default')
      return
    }
    if (ts.isVariableStatement(st)) {
      const keep = []
      const drop = []
      for (const d of st.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && removed.has(d.name.text)) drop.push(d)
        else keep.push(d)
      }
      if (!drop.length) return
      for (const d of drop) names.push(d.name.text)
      if (keep.length) edits.push({ start: st.getStart(sf), end: st.getEnd(), replacement: renderVariable(st, keep, sf) })
      else removeStmt(st, idx)
      return
    }
    const exportName = exportNames[0]
    if (!exportName || !removed.has(exportName)) return
    removeStmt(st, idx)
    names.push(exportName)
    if (isDefault && declNames[0]) alias.set(declNames[0], 'default')
  })
  const hasExportStatement = (sourceFile) =>
    sourceFile.statements.some(
      (s) =>
        ts.isExportDeclaration(s) ||
        ts.isExportAssignment(s) ||
        (ts.canHaveModifiers(s) && (ts.getModifiers(s) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword)),
    )
  let out = applyEdits(text, edits)
  // 导出被删光的文件会退化成「脚本」（顶层声明变全局、且不再是模块）——补一个 `export {}`
  if (names.length && hasExportStatement(sf) && !hasExportStatement(parse(file, out))) out = out.replace(/\s*$/, '') + eolOf(text) + 'export {}' + eolOf(text)
  return { text: out, names, alias, edits: edits.length }
}

// ── ① exports ──
async function stepExports(g) {
  const plans = []
  ctx.orig.clear()
  ctx.removedByFile.clear()
  ctx.deleted.clear()
  ctx.alias.clear()
  for (const [id] of g.prod.rendered) {
    const file = fileOf(id)
    if (!isSource(file) || isTest(file)) continue
    const removed = removedEverywhere(g, id)
    if (!removed?.length) continue
    const text = read(file)
    ctx.orig.set(file, text)
    ctx.removedByFile.set(file, new Set(removed))
    const plan = planExports(file, text, ctx.removedByFile.get(file), protectFor(file), unexportFor(file), recordPrune)
    if (plan.names.length) plans.push({ file, ...plan })
  }
  const count = plans.reduce((n, p) => n + p.names.length, 0)
  log(`  ① 计划：${count} 个导出 / ${plans.length} 个文件`)
  if (DRY) {
    for (const p of [...plans].sort((a, b) => b.names.length - a.names.length).slice(0, 25))
      log(`     ${String(p.names.length).padStart(3)}  ${p.file}`)
    return 0
  }
  if (!plans.length) return 0
  const before = plans.reduce((n, p) => n + lineCount(ctx.orig.get(p.file)), 0)
  for (const p of plans) {
    write(p.file, p.text)
    ctx.deleted.set(p.file, new Set(p.names))
    ctx.alias.set(p.file, p.alias)
  }
  // 回滚所需的原文落盘：restoreLoop 若中途崩了，`resume` 可以不重新构建接着跑
  writeFileSync(
    RESUME_FILE,
    JSON.stringify({
      orig: [...ctx.orig],
      removedByFile: [...ctx.removedByFile].map(([f, s]) => [f, [...s]]),
    }),
  )
  await restoreLoop()
  rmSync(RESUME_FILE, { force: true })
  const after = plans.reduce((n, p) => n + lineCount(read(p.file)), 0)
  log(`  ① 完成：${plans.length} 个文件，行数 ${before} → ${after}`)
  // 收敛签名：回滚之后真正删掉的名字集合
  return [...ctx.deleted].flatMap(([file, names]) => [...names].map((n) => `${file}:${n}`)).sort().join('\n')
}

const findDeleted = (d) => {
  if (!d.missing) return null
  const base = extless(d.missing.module ?? d.file)
  for (const [file, names] of ctx.deleted) {
    if (extless(file) !== base) continue
    const byTest = isTest(d.file)
    const sameFile = !d.missing.module
    if (names.has(d.missing.name)) return { file, name: d.missing.name, byTest, sameFile }
    const a = ctx.alias.get(file)?.get(d.missing.name)
    if (a) return { file, name: a, byTest, sameFile }
  }
  return null
}
let tsOptions = null
const resolveSpec = (spec, fromFile) => {
  tsOptions ??= loadTsconfig(ROOT).options
  const r = ts.resolveModuleName(spec, abs(fromFile), tsOptions, ts.sys).resolvedModule // 第二参是所在文件，不是目录
  return r ? path.relative(ROOT, r.resolvedFileName).replace(/\\/g, '/') : null
}
const TRACE = Boolean(process.env.STS_TRACE)
/** 引用点经由桶文件/转手模块再导出时，顺着 `export … from` 找到真正被删的源头。 */
const traceMissing = (d, depth = 0) => {
  if (!d.missing) return null
  if (TRACE) log(`  ${'  '.repeat(depth)}trace ${d.missing.name} in ${d.missing.module ?? '(same file)'}`)
  const direct = findDeleted(d)
  if (direct) {
    if (TRACE) log(`  ${'  '.repeat(depth)}→ hit ${direct.file}`)
    return direct
  }
  if (direct) return direct
  if (!d.missing.module || depth > 4) return null
  const modFile = [d.missing.module + '.ts', d.missing.module + '.tsx'].find((f) => existsSync(abs(f)))
  if (!modFile) return null
  const sf = parse(modFile, read(modFile))
  const hop = (spec, name) => {
    const target = resolveSpec(spec, modFile)
    return target ? traceMissing({ ...d, missing: { module: extless(target), name } }, depth + 1) : null
  }
  for (const st of sf.statements) {
    if (!ts.isExportDeclaration(st) || !st.moduleSpecifier || !st.exportClause || !ts.isNamedExports(st.exportClause)) continue
    const el = st.exportClause.elements.find((e) => e.name.text === d.missing.name)
    if (el) {
      const r = hop(st.moduleSpecifier.text, el.propertyName?.text ?? el.name.text)
      if (r) return r
    }
  }
  for (const st of sf.statements) {
    if (!ts.isExportDeclaration(st) || !st.moduleSpecifier || st.exportClause) continue
    const r = hop(st.moduleSpecifier.text, d.missing.name)
    if (r) return r
  }
  // 已经在更早的轮次里被摘掉的再导出项：靠记录继续往源头走（被引用方保下来时还要还原这一项）
  for (const rec of state.pruned[modFile] ?? []) {
    if (rec.name !== d.missing.name) continue
    const r = hop((rec.specRaw ?? rec.spec).replace(/^['"]|['"]$/g, ''), rec.local)
    if (r) return { ...r, links: [{ file: modFile, rec }, ...(r.links ?? [])] }
  }
  return null
}
const printDiags = (diags, n = 25) => {
  for (const d of diags.slice(0, n)) log(`     ${d.file}:${d.line}:${d.col} TS${d.code} ${d.message.slice(0, 200)}`)
}
/** 记下被摘掉的再导出项（file 是桶/转手模块，rec.name 是它对外的名字，rec.local 是源头名字）。 */
const recordPrune = (file, rec) => {
  if (!rec.spec) return
  state.pruned[file] ??= []
  if (!state.pruned[file].some((r) => r.name === rec.name && r.spec === rec.spec && r.local === rec.local)) state.pruned[file].push(rec)
}
/** 还原一个被摘掉的再导出项（引用方后来又被保下来时）。 */
const readdPruned = (file, rec) => {
  const text = read(file)
  const sf = parse(file, text)
  const st = sf.statements.find((s) => ts.isExportDeclaration(s) && s.moduleSpecifier && s.moduleSpecifier.getText(sf) === rec.spec)
  const eol = eolOf(text)
  if (st?.exportClause && ts.isNamedExports(st.exportClause)) {
    const items = st.exportClause.elements.map((e) => e.getText(sf))
    if (items.includes(rec.text)) return
    items.push(rec.text)
    const replacement = st.getText(sf).includes('\n')
      ? `export {\n  ${items.join(`,\n  `)},\n} from ${rec.spec}`
      : `export { ${items.join(', ')} } from ${rec.spec}`
    write(file, applyEdits(text, [{ start: st.getStart(sf), end: st.getEnd(), replacement }]))
  } else {
    write(file, text.replace(/\s*$/, '') + eol + `export { ${rec.text} } from ${rec.spec}` + eol)
  }
}
/**
 * tsc → 处理「引用了已删名字」的错误，直到 0 错：
 *   测试引用 → 永久保留；活代码引用 → 本轮保留；本文件内局部引用 → 只去 export；
 *   别处**没人引用**的具名再导出行（桶文件/转手模块里的 `export { x } from`）→ 摘掉这一项。
 */
async function restoreLoop() {
  const total = { test: 0, ref: 0, unexport: 0, pruned: 0, testsDeleted: 0 }
  for (let round = 0; ; round++) {
    if (round > 20) throw new Error('回滚 20 轮未收敛')
    const { diagnostics } = typeCheck(ROOT)
    if (!diagnostics.length) break
    const hits = []
    const reexports = []
    const unknown = []
    const deleteTests = new Set()
    for (const d of diagnostics) {
      // 不在门禁里的上游对照测试（从不运行）：引用了已删代码就连测试一起删
      if (isTest(d.file) && !isGateTest(d.file)) {
        deleteTests.add(d.file)
        continue
      }
      const hit = traceMissing(d)
      if (!hit) unknown.push(d)
      else if (d.site === 'reexport-named' && !isTest(d.file)) reexports.push({ d, hit })
      else hits.push(hit)
    }
    for (const f of deleteTests) {
      rmSync(abs(f))
      total.testsDeleted++
      log(`     删除不在门禁里的对照测试（引用了已删代码）：${f}`)
    }
    if (!hits.length && !reexports.length && !deleteTests.size) {
      log(`  ✗ 摇树后出现 ${unknown.length} 条无法归因于本次删除的 tsc 错误：`)
      printDiags(unknown)
      throw new Error('tsc 错误')
    }
    const byFile = new Map()
    for (const h of hits) {
      let kind = 'ref'
      if (h.byTest) {
        state.protect[h.file] ??= {}
        state.protect[h.file][h.name] = 'test'
        kind = 'test'
      } else if (h.sameFile) {
        state.unexport[h.file] ??= []
        if (!state.unexport[h.file].includes(h.name)) state.unexport[h.file].push(h.name)
        kind = 'unexport'
      } else {
        if (!ctx.refProtect.has(h.file)) ctx.refProtect.set(h.file, new Set())
        ctx.refProtect.get(h.file).add(h.name)
      }
      // 走到这一步的名字要留在模块里导出：把途经被摘掉的再导出行还原
      if (kind !== 'unexport') {
        for (const link of h.links ?? []) {
          const list = state.pruned[link.file]
          if (list) state.pruned[link.file] = list.filter((r) => !(r.name === link.rec.name && r.spec === link.rec.spec && r.local === link.rec.local))
          readdPruned(link.file, link.rec)
        }
      }
      total[kind]++
      if (!byFile.has(h.file)) byFile.set(h.file, new Set())
      byFile.get(h.file).add(`${h.name}(${kind})`)
    }
    for (const [file] of byFile) {
      const plan = planExports(file, ctx.orig.get(file), ctx.removedByFile.get(file), protectFor(file), unexportFor(file), recordPrune)
      write(file, plan.text)
      ctx.deleted.set(file, new Set(plan.names))
      ctx.alias.set(file, plan.alias)
    }
    // 再导出行：源头名字这轮已被引用方保下来的就不动，否则摘掉这一项
    const prunedFiles = new Set()
    for (const { d, hit } of reexports) {
      if (protectFor(hit.file).has(hit.name)) continue
      const text = read(d.file)
      const sf = parse(d.file, text)
      const st = sf.statements.find((s) => ts.isExportDeclaration(s) && s.getStart(sf) <= d.start && d.start < s.getEnd())
      if (!st?.exportClause || !ts.isNamedExports(st.exportClause)) continue
      const el = st.exportClause.elements.find((e) => e.name.text === d.missing.name)
      if (!el) continue
      // 记下来源：之后若有引用方要这个名字，靠记录溯源并还原这一行
      const target = resolveSpec(st.moduleSpecifier.text, d.file)
      const rec = {
        name: d.missing.name,
        local: el.propertyName?.text ?? el.name.text,
        spec: st.moduleSpecifier.getText(sf),
        specRaw: st.moduleSpecifier.text,
        target: target ? extless(target) : null,
        text: el.getText(sf),
      }
      state.pruned[d.file] ??= []
      if (!state.pruned[d.file].some((r) => r.name === rec.name && r.spec === rec.spec && r.local === rec.local)) state.pruned[d.file].push(rec)
      const keep = st.exportClause.elements.filter((e) => e !== el)
      write(d.file, keep.length ? applyEdits(text, [{ start: st.getStart(sf), end: st.getEnd(), replacement: renderExportList(st, keep, sf) }]) : applyEdits(text, [removeRangeFor(sf, text, st)]))
      prunedFiles.add(d.file)
      total.pruned++
    }
    if (!hits.length && !prunedFiles.size && !deleteTests.size) {
      log(`  ✗ 摇树后出现 ${unknown.length} 条无法归因于本次删除的 tsc 错误（另有 ${reexports.length} 条再导出无法处理）：`)
      printDiags(unknown)
      for (const { d } of reexports.slice(0, 8)) log(`     ${d.file}:${d.line}:${d.col} TS${d.code} ${d.message.slice(0, 160)}`)
      throw new Error('tsc 错误')
    }
    saveState(state)
    log(`     tsc 报 ${diagnostics.length} 条 → 回滚 ${hits.length} 处${byFile.size ? '：' + [...byFile.entries()].map(([f, s]) => `${f.split('/').pop()}[${[...s].join(' ')}]`).slice(0, 6).join('  ') : ''}；摘掉再导出 ${total.pruned ? prunedFiles.size + ' 个文件' : 0}`)
  }
  if (total.test + total.ref + total.unexport + total.pruned + total.testsDeleted)
    log(`  ① 回滚小计：测试引用 ${total.test} / 活代码引用 ${total.ref} / 本文件内引用改为不导出 ${total.unexport} / 摘掉的再导出项 ${total.pruned} / 删除的非门禁对照测试 ${total.testsDeleted}`)
}

// ── ② locals ──
/** 初始化表达式是否可能有副作用（可能有 → true，即不删）。 */
const hasSideEffect = (node) => {
  let found = false
  const visit = (n) => {
    if (found) return
    if (
      ts.isCallExpression(n) ||
      ts.isNewExpression(n) ||
      ts.isAwaitExpression(n) ||
      ts.isYieldExpression(n) ||
      ts.isTaggedTemplateExpression(n) ||
      ts.isDeleteExpression(n) ||
      ts.isPrefixUnaryExpression(n) ||
      ts.isPostfixUnaryExpression(n) ||
      (ts.isBinaryExpression(n) && (ts.isAssignmentOperator(n.operatorToken.kind) || n.operatorToken.kind === ts.SyntaxKind.CommaToken))
    ) {
      found = true
      return
    }
    ts.forEachChild(n, visit)
  }
  visit(node)
  return found
}
/** 只被写入、从未被读的变量 tsc 也算「未读」，但删掉会让写入处报找不到名字 → 先查有没有写入。 */
const isWrittenSomewhere = (sf, name) => {
  let found = false
  const visit = (n) => {
    if (found) return
    if (ts.isBinaryExpression(n) && ts.isIdentifier(n.left) && n.left.text === name && ts.isAssignmentOperator(n.operatorToken.kind)) {
      found = true
      return
    }
    if (
      (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
      ts.isIdentifier(n.operand) &&
      n.operand.text === name &&
      (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)
    ) {
      found = true
      return
    }
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return found
}
/** @returns {{start:number,end:number,replacement?:string}|{specifier: object, st: object}|null} */
const planUnused = (sf, node, d) => {
  const parent = node.parent
  if (d.code === 6192 && ts.isImportDeclaration(parent)) return removeRangeFor(sf, sf.text, parent)
  if (ts.isImportSpecifier(parent)) return { specifier: parent, st: parent.parent.parent.parent }
  if (ts.isImportClause(parent) && parent.name === node) {
    const st = parent.parent
    if (!parent.namedBindings) return removeRangeFor(sf, sf.text, st)
    const nb = parent.namedBindings
    const keepNs = ts.isNamespaceImport(nb)
    return {
      start: st.getStart(sf),
      end: st.getEnd(),
      replacement: renderImport(st, sf, { keepDefault: false, keepNs, keepNamed: keepNs ? [] : nb.elements }),
    }
  }
  if (ts.isNamespaceImport(parent)) return removeRangeFor(sf, sf.text, parent.parent.parent)
  if (ts.isVariableDeclaration(parent)) {
    const list = parent.parent
    const st = list.parent
    if (!ts.isSourceFile(st.parent) || hasDeclare(st) || parent.name !== node) return null
    if (parent.initializer && hasSideEffect(parent.initializer)) return null
    if (ts.isIdentifier(parent.name) && isWrittenSomewhere(sf, parent.name.text)) return null
    if (list.declarations.length === 1) return removeRangeFor(sf, sf.text, st)
    const keep = list.declarations.filter((x) => x !== parent)
    return { start: st.getStart(sf), end: st.getEnd(), replacement: renderVariable(st, keep, sf) }
  }
  if (
    parent.name === node &&
    ts.isSourceFile(parent.parent) &&
    !hasDeclare(parent) &&
    (ts.isFunctionDeclaration(parent) ||
      ts.isClassDeclaration(parent) ||
      ts.isEnumDeclaration(parent) ||
      ts.isTypeAliasDeclaration(parent) ||
      ts.isInterfaceDeclaration(parent))
  ) {
    return removeRangeFor(sf, sf.text, parent)
  }
  return null
}
async function stepLocals() {
  let removedTotal = 0
  for (let round = 0; round < 15; round++) {
    const { diagnostics, program } = typeCheck(ROOT, { noUnusedLocals: true })
    const plans = new Map()
    const specifierGroups = new Map()
    let candidates = 0
    const push = (file, edit, count = 1) => {
      if (!edit) return
      // 同一条语句只允许一条整句替换：一条 import 里的多个未用说明符在下面合并成一条
      const cur = plans.get(file) ?? { text: read(file), edits: [] }
      if (cur.edits.some((e) => e.start === edit.start)) return
      cur.edits.push(edit)
      plans.set(file, cur)
      candidates += count
    }
    for (const d of diagnostics) {
      if (!d.file || isTest(d.file) || !isSource(d.file) || ![6133, 6192, 6196].includes(d.code)) continue
      if (ONLY && !d.file.includes(ONLY)) continue
      if (state.localSkip[d.file]?.includes('*')) continue
      const sf = program.getSourceFile(abs(d.file))
      if (!sf) continue
      const plan = planUnused(sf, ts.getTokenAtPosition(sf, d.start), d)
      if (!plan) continue
      if (plan.specifier) {
        const key = `${d.file}@${plan.st.getStart(sf)}`
        if (!specifierGroups.has(key)) specifierGroups.set(key, { file: d.file, sf, st: plan.st, set: new Set() })
        specifierGroups.get(key).set.add(plan.specifier)
        continue
      }
      push(d.file, plan)
    }
    for (const { file, sf, st, set } of specifierGroups.values()) {
      const c = st.importClause
      const keepNamed = c.namedBindings.elements.filter((e) => !set.has(e))
      if (keepNamed.length === 0 && !c.name) push(file, removeRangeFor(sf, sf.text, st), set.size)
      else push(file, { start: st.getStart(sf), end: st.getEnd(), replacement: renderImport(st, sf, { keepDefault: Boolean(c.name), keepNs: false, keepNamed }) }, set.size)
    }
    if (!plans.size) break
    for (const [file, p] of plans) {
      if (!ctx.localOrig.has(file)) ctx.localOrig.set(file, p.text)
      write(file, applyEdits(p.text, p.edits))
    }
    removedTotal += candidates
    log(`  ② 第 ${round + 1} 轮：删 ${candidates} 处未用局部声明/导入（${plans.size} 个文件）`)
  }
  // 正常 tsc 复核；出错的文件整份还原并跳过
  for (let round = 0; ; round++) {
    const { diagnostics } = typeCheck(ROOT)
    if (!diagnostics.length) break
    if (round > 5) throw new Error('locals 复核未收敛')
    const bad = [...new Set(diagnostics.map((d) => d.file))]
    for (const file of bad) {
      if (!ctx.localOrig.has(file)) {
        log(`  ✗ locals 之后出现无法归因的错误：`)
        printDiags(diagnostics)
        throw new Error('tsc 错误')
      }
      log(`     ✗ ${file} 在 locals 之后报错，整份还原：`)
      printDiags(diagnostics.filter((d) => d.file === file), 6)
      write(file, ctx.localOrig.get(file))
      state.localSkip[file] = ['*']
    }
    saveState(state)
  }
  log(`  ② 累计删 ${removedTotal} 处`)
  return removedTotal
}

// ── 入口 ──
const ensureBaseline = (g) => {
  if (state.baseline) return
  state.baseline = { outputs: Object.fromEntries(g.prod.outputs) }
  saveState(state)
}
const commands = {
  // 只跑产品构建并记下产物哈希（必须在动 src 之前执行一次）
  async baseline() {
    const g = await collectBuildGraph(ROOT)
    state.baseline = { outputs: Object.fromEntries(g.outputs) }
    saveState(state)
    log(`基线已记录：${g.outputs.size} 个产物文件`)
  },
  async exports() {
    const g = await tripleGraph()
    ensureBaseline(g)
    const sig = await stepExports(g)
    return sig ? 0 : 0
  },
  async locals() {
    await stepLocals()
  },
  async deadfiles() {
    const { deadfiles: run } = await import('./source-tree-shake.deadfiles.mjs')
    await run({ ROOT, state, DRY, log, read, write, isTest, isGateTest, isSource, listSources, tripleGraph, lineCount })
  },
  // 调试：按 resume 的方式载入上下文，逐条打印诊断能不能归因、卡在哪一步（不改磁盘）
  async trace() {
    const r = JSON.parse(readFileSync(RESUME_FILE, 'utf8'))
    for (const [f, t] of r.orig) ctx.orig.set(f, t)
    for (const [f, s] of r.removedByFile) ctx.removedByFile.set(f, new Set(s))
    for (const f of ctx.orig.keys()) {
      const plan = planExports(f, ctx.orig.get(f), ctx.removedByFile.get(f), protectFor(f), unexportFor(f), recordPrune)
      ctx.deleted.set(f, new Set(plan.names))
      ctx.alias.set(f, plan.alias)
    }
    const { diagnostics } = typeCheck(ROOT)
    for (const d of diagnostics) {
      const hit = traceMissing(d)
      log(hit ? `HIT  ${JSON.stringify(hit)}  ${d.file}:${d.line}` : `MISS ${d.file}:${d.line}:${d.col} TS${d.code} site=${d.site} missing=${JSON.stringify(d.missing)}`)
      if (!hit && d.missing?.module && TRACE) {
        for (const [file, names] of ctx.deleted) if (file.includes('pane-visibility')) log(`     deleted[${file}] = ${[...names].join(',')}`)
        log(`     pruned[${d.missing.module}.ts] = ${JSON.stringify(state.pruned[d.missing.module + '.ts'] ?? null)}`)
      }
    }
  },
  // exports 步骤的回滚中途崩了之后：从落盘的原文接着回滚（不用重新构建）
  async resume() {
    const r = JSON.parse(readFileSync(RESUME_FILE, 'utf8'))
    for (const [f, t] of r.orig) ctx.orig.set(f, t)
    for (const [f, s] of r.removedByFile) ctx.removedByFile.set(f, new Set(s))
    // 磁盘状态可能停在任意一轮：先按当前保护名单把所有文件重写成同一份模型
    for (const f of ctx.orig.keys()) {
      const plan = planExports(f, ctx.orig.get(f), ctx.removedByFile.get(f), protectFor(f), unexportFor(f), recordPrune)
      write(f, plan.text)
      ctx.deleted.set(f, new Set(plan.names))
      ctx.alias.set(f, plan.alias)
    }
    await restoreLoop()
    rmSync(RESUME_FILE, { force: true })
  },
  async all() {
    let prevSig = ''
    for (let iter = 1; iter <= 8; iter++) {
      log(`── 外层第 ${iter} 轮 ──`)
      const g = await tripleGraph()
      ensureBaseline(g)
      // locals 在前：先清掉「自己已经没人用」的局部声明，免得它们引用着待删的导出
      await stepLocals()
      const sig = await stepExports(g)
      if (!sig || sig === prevSig) break
      prevSig = sig
      ctx.refProtect.clear() // 下一轮重新尝试被活代码引用过的名字
    }
    log('── ③ deadfiles ──')
    const { deadfiles } = await import('./source-tree-shake.deadfiles.mjs')
    await deadfiles({ ROOT, state, DRY, log, read, write, isTest, isGateTest, isSource, listSources, tripleGraph, lineCount })
    return commands.verify()
  },
  async verify() {
    const { diagnostics } = typeCheck(ROOT)
    log(`tsc：${diagnostics.length} 条诊断`)
    printDiags(diagnostics)
    const g = await collectBuildGraph(ROOT)
    const base = state.baseline?.outputs ?? {}
    const now = Object.fromEntries(g.outputs)
    const baseKeys = new Set(Object.keys(base))
    const nowKeys = new Set(Object.keys(now))
    const onlyBase = [...baseKeys].filter((k) => !nowKeys.has(k))
    const onlyNow = [...nowKeys].filter((k) => !baseKeys.has(k))
    const changed = [...baseKeys].filter((k) => nowKeys.has(k) && now[k] !== base[k])
    log(`构建产物：基线 ${baseKeys.size} 个 / 现在 ${nowKeys.size} 个；内容变化 ${changed.length}；仅基线有 ${onlyBase.length}；仅现在有 ${onlyNow.length}`)
    for (const k of [...changed, ...onlyBase, ...onlyNow].slice(0, 25)) log(`     ${k}`)
    log(`src 行数（ts/tsx/css）：${srcLines().toLocaleString('en-US')}`)
    const ok = diagnostics.length === 0 && !changed.length && !onlyBase.length && !onlyNow.length
    log(ok ? '✔ 产物与基线逐文件一致，tsc 0 错' : '✘ 与基线不一致')
    return ok ? 0 : 1
  },
}

if (!commands[command]) {
  console.error(`未知命令：${command}（可选：${Object.keys(commands).join(' / ')}）`)
  process.exit(2)
}
const code = await commands[command]()
process.exit(typeof code === 'number' ? code : 0)
