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
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { collectBuildGraph } from './lib/build-graph.mjs'
import { typeCheck } from './lib/typecheck.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const WORK = process.env.MIRACH_STS_WORK ?? path.join(os.tmpdir(), 'mirach-source-tree-shake')
mkdirSync(WORK, { recursive: true })
const STATE_FILE = path.join(WORK, 'state.json')
const argv = process.argv.slice(2)
const command = argv.find((a) => !a.startsWith('--')) ?? 'all'
const DRY = argv.includes('--dry')
const log = (...a) => console.log(...a)

const isTest = (p) => /\.test\.tsx?$/.test(p)
const isSource = (p) => /^src\/.*\.(ts|tsx)$/.test(p) && !/\.d\.ts$/.test(p)
const extless = (p) => p.replace(/\.(ts|tsx)$/, '')
const abs = (p) => path.join(ROOT, p)
const read = (p) => readFileSync(abs(p), 'utf8')
const write = (p, s) => writeFileSync(abs(p), s)
const lineCount = (s) => s.split('\n').length
const parse = (file, text) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
const applyEdits = (text, edits) => {
  let out = text
  for (const e of [...edits].sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + (e.replacement ?? '') + out.slice(e.end)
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
  const base = { protect: {}, unexport: {}, localSkip: {}, baseline: null }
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
const removeRange = (sf, text, st, idx) => {
  const prev = idx > 0 ? sf.statements[idx - 1] : undefined
  // 首条语句只删语句本身（保住文件头注释）；其后从上一条结尾开始删，连前导注释一起
  const start = prev ? prev.getEnd() : st.getStart(sf)
  let end = st.getEnd()
  const m = /^(\r?\n)+/.exec(text.slice(end))
  if (m) end += m[0].length
  return { start, end, replacement: prev ? '\n' : '' }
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
  return st.getText(sf).includes('\n')
    ? `export ${kw}{\n  ${items.join(',\n  ')},\n}${from}`
    : `export ${kw}{ ${items.join(', ')} }${from}`
}
const renderImport = (st, sf, { keepDefault, keepNs, keepNamed }) => {
  const c = st.importClause
  const parts = []
  if (keepDefault) parts.push(c.name.text)
  if (keepNs) parts.push(`* as ${c.namedBindings.name.text}`)
  if (keepNamed.length) parts.push(`{ ${keepNamed.map((e) => e.getText(sf)).join(', ')} }`)
  return `import ${c.isTypeOnly ? 'type ' : ''}${parts.join(', ')} from ${st.moduleSpecifier.getText(sf)}`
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
const planExports = (file, text, removed, protect, unexport) => {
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
      for (const e of drop) names.push(e.name.text)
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
  return { text: applyEdits(text, edits), names, alias, edits: edits.length }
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
    const plan = planExports(file, text, ctx.removedByFile.get(file), protectFor(file), unexportFor(file))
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
  await restoreLoop()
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
const printDiags = (diags, n = 25) => {
  for (const d of diags.slice(0, n)) log(`     ${d.file}:${d.line}:${d.col} TS${d.code} ${d.message.slice(0, 200)}`)
}
/** tsc → 把「引用了已删名字」的错误逐个回滚，直到 0 错。 */
async function restoreLoop() {
  const total = { test: 0, ref: 0, unexport: 0 }
  for (let round = 0; ; round++) {
    if (round > 20) throw new Error('回滚 20 轮未收敛')
    const { diagnostics } = typeCheck(ROOT)
    if (!diagnostics.length) break
    const hits = []
    const unknown = []
    for (const d of diagnostics) {
      const hit = findDeleted(d)
      if (hit) hits.push(hit)
      else unknown.push(d)
    }
    if (!hits.length) {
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
      total[kind]++
      if (!byFile.has(h.file)) byFile.set(h.file, new Set())
      byFile.get(h.file).add(`${h.name}(${kind})`)
    }
    for (const [file] of byFile) {
      const plan = planExports(file, ctx.orig.get(file), ctx.removedByFile.get(file), protectFor(file), unexportFor(file))
      write(file, plan.text)
      ctx.deleted.set(file, new Set(plan.names))
      ctx.alias.set(file, plan.alias)
    }
    saveState(state)
    log(`     tsc 报 ${diagnostics.length} 条 → 回滚 ${hits.length} 处：${[...byFile.entries()].map(([f, s]) => `${f.split('/').pop()}[${[...s].join(' ')}]`).slice(0, 6).join('  ')}`)
  }
  if (total.test + total.ref + total.unexport)
    log(`  ① 回滚小计：测试引用 ${total.test} / 活代码引用 ${total.ref} / 本文件内引用改为不导出 ${total.unexport}`)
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
const planUnused = (sf, text, node, d) => {
  const parent = node.parent
  if (d.code === 6192 && ts.isImportDeclaration(parent)) return removeRangeFor(sf, text, parent)
  if (ts.isImportSpecifier(parent)) {
    const st = parent.parent.parent.parent
    const named = parent.parent
    if (named.elements.length === 1 && !st.importClause.name) return removeRangeFor(sf, text, st)
    const keepNamed = named.elements.filter((e) => e !== parent)
    return { start: st.getStart(sf), end: st.getEnd(), replacement: renderImport(st, sf, { keepDefault: Boolean(st.importClause.name), keepNs: false, keepNamed }) }
  }
  if (ts.isImportClause(parent) && parent.name === node) {
    const st = parent.parent
    if (!parent.namedBindings) return removeRangeFor(sf, text, st)
    const nb = parent.namedBindings
    const keepNs = ts.isNamespaceImport(nb)
    return {
      start: st.getStart(sf),
      end: st.getEnd(),
      replacement: renderImport(st, sf, { keepDefault: false, keepNs, keepNamed: keepNs ? [] : nb.elements }),
    }
  }
  if (ts.isNamespaceImport(parent)) return removeRangeFor(sf, text, parent.parent.parent)
  if (ts.isVariableDeclaration(parent)) {
    const list = parent.parent
    const st = list.parent
    if (!ts.isSourceFile(st.parent) || hasDeclare(st) || parent.name !== node) return null
    if (parent.initializer && hasSideEffect(parent.initializer)) return null
    if (list.declarations.length === 1) return removeRangeFor(sf, text, st)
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
    return removeRangeFor(sf, text, parent)
  }
  return null
}
async function stepLocals() {
  let removedTotal = 0
  for (let round = 0; round < 15; round++) {
    const { diagnostics, program } = typeCheck(ROOT, { noUnusedLocals: true })
    const plans = new Map()
    let candidates = 0
    for (const d of diagnostics) {
      if (!d.file || isTest(d.file) || !isSource(d.file) || ![6133, 6192, 6196].includes(d.code)) continue
      if (state.localSkip[d.file]?.includes('*')) continue
      const sf = program.getSourceFile(abs(d.file))
      if (!sf) continue
      const edit = planUnused(sf, read(d.file), ts.getTokenAtPosition(sf, d.start), d)
      if (!edit) continue
      candidates++
      const cur = plans.get(d.file) ?? { text: read(d.file), edits: [] }
      cur.edits.push(edit)
      plans.set(d.file, cur)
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
      write(file, ctx.localOrig.get(file))
      state.localSkip[file] = ['*']
      log(`     还原 ${file}（locals 复核报错）`)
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
  async exports() {
    const g = await tripleGraph()
    ensureBaseline(g)
    const sig = await stepExports(g)
    return sig ? 0 : 0
  },
  async locals() {
    await stepLocals()
  },
  async all() {
    let prevSig = ''
    for (let iter = 1; iter <= 8; iter++) {
      log(`── 外层第 ${iter} 轮 ──`)
      const g = await tripleGraph()
      ensureBaseline(g)
      const sig = await stepExports(g)
      if (!sig || sig === prevSig) break
      prevSig = sig
      ctx.refProtect.clear() // locals 可能删掉了引用方；下一轮重新尝试这些名字
      await stepLocals()
    }
    log('── ③ deadfiles ──')
    const { deadfiles } = await import('./source-tree-shake.deadfiles.mjs')
    await deadfiles({ state, DRY, log, read, write, isTest, isSource, listSources, tripleGraph })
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
