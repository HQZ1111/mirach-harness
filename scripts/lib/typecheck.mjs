/**
 * 进程内的 tsc：读仓库 tsconfig.json（尊重 include/exclude/paths），返回诊断。
 * 比每次起 `tsc` 进程省掉启动与配置解析，且能拿到 program 做模块解析。
 */
import path from 'node:path'
import ts from 'typescript'

export function loadTsconfig(root) {
  const configPath = path.join(root, 'tsconfig.json')
  return ts.getParsedCommandLineOfConfigFile(configPath, {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => {
      throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n'))
    },
  })
}

/** @param {{ noUnusedLocals?: boolean }} [opts] */
export function typeCheck(root, opts = {}) {
  const parsed = loadTsconfig(root)
  const options = { ...parsed.options, noEmit: true, noUnusedLocals: Boolean(opts.noUnusedLocals) }
  const program = ts.createProgram({ rootNames: parsed.fileNames, options })
  const diagnostics = ts.getPreEmitDiagnostics(program).map((d) => describe(root, program, options, d))
  return { program, options, diagnostics }
}

/** 把诊断摊平成可携带的信息；missing = 「引用了不存在的名字/导出」时的目标。 */
export function describe(root, program, options, d) {
  const out = {
    code: d.code,
    message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
    file: null,
    line: 0,
    col: 0,
    start: 0,
    site: null, // 'reexport-named' | 'reexport-star' | 'import'：出错位置所在语句的形态
    missing: null, // { module: 'src/…'（无扩展名）或 null（本文件）, name }
  }
  if (!d.file) return out
  const sf = d.file
  const rel = (abs) => path.relative(root, abs).replace(/\\/g, '/')
  out.file = rel(sf.fileName)
  out.start = d.start ?? 0
  out.file = rel(sf.fileName)
  const pos = sf.getLineAndCharacterOfPosition(d.start ?? 0)
  out.line = pos.line + 1
  out.col = pos.character + 1
  const m =
    /^Cannot find name '([^']+)'/.exec(out.message) ??
    /^Cannot find namespace '([^']+)'/.exec(out.message) ??
    /has no exported member (?:named )?'([^']+)'/.exec(out.message) ??
    /declares '([^']+)' locally, but it is not exported/.exec(out.message) ??
    /^Property '([^']+)' does not exist on type 'typeof import/.exec(out.message) ??
    /^Export '([^']+)' is not defined in module/.exec(out.message) ??
    /^'([^']+)' cannot be used as a value because it was (?:imported|exported) using '(?:import|export) type'/.exec(out.message) ??
    null
  if (m) {
    const name = m[1]
    out.missing = { module: null, name }
    if (d.code !== 2304 && d.code !== 2552) {
      // 从出错位置向上找 import/export … from / import()，解析出目标模块
      let node = ts.getTokenAtPosition(sf, out.start)
      while (node && !ts.isSourceFile(node)) {
        if (ts.isExportDeclaration(node) && node.moduleSpecifier)
          out.site = node.exportClause && ts.isNamedExports(node.exportClause) ? 'reexport-named' : 'reexport-star'
        else if (ts.isImportDeclaration(node)) out.site = 'import'
        const spec = ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
          ? node.moduleSpecifier
          : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteralLike(node.argument.literal)
            ? node.argument.literal
            : null
        if (spec) {
          // 第二个参数是「所在文件」而不是所在目录——传目录会再上一层，相对导入全部解析失败
          const r = ts.resolveModuleName(spec.text, sf.fileName, options, ts.sys).resolvedModule
          out.missing.module = r ? rel(r.resolvedFileName).replace(/\.(d\.ts|ts|tsx)$/, '') : spec.text
          break
        }
        node = node.parent
      }
    }
  }
  return out
}
