/**
 * 真实 Vite 构建的只读观察口（不落盘）：Rollup 的模块图 + 各 chunk 的渲染信息 +
 * 产物内容哈希。dead-code-report 与 source-tree-shake 共用，保证两者看的是同一份事实。
 *
 * 一次构建常驻约 2GB 堆（ModuleInfo 带 ast/code），同进程连跑三次会 OOM——
 * 所以 collectBuildGraph 默认**起子进程**跑构建，只把小字段序列化回来。
 */
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const SELF = fileURLToPath(import.meta.url)
export const normId = (p) => p.replace(/\\/g, '/').replace(/\?.*$/, '').replace(/^\u0000/, '')

/** ModuleInfo 的键名随打包器版本变；这里取静态/动态导入目标。 */
export const staticImports = (info) => info.importedIds ?? info.imports ?? []
export const dynamicImports = (info) => info.dynamicallyImportedIds ?? info.dynamicImports ?? []

const slimInfo = (info) => ({
  isEntry: info.isEntry,
  isIncluded: info.isIncluded,
  imported: staticImports(info).map(normId),
  dynamic: dynamicImports(info).map(normId),
  importers: (info.importers ?? []).map(normId),
  dynamicImporters: (info.dynamicImporters ?? []).map(normId),
  exports: info.exports ?? [],
})

/**
 * @param {string} root
 * @param {{ mode?: 'production' | 'development', env?: Record<string, string> }} [opts]
 *   mode='development' 得到「dev 分支为真」的模块图（import.meta.env.DEV /
 *   process.env.NODE_ENV !== 'production' 下的代码在产物里是活的）；env 临时
 *   注入 VITE_* 环境变量（如 VITE_PERF_PROBE=1 的探针分支）。
 * @returns {Promise<{
 *   src: string,
 *   info: Map<string, object>,        // 绝对路径（正斜杠）→ 精简 ModuleInfo
 *   rendered: Map<string, object>,    // 绝对路径 → chunk.modules 条目（renderedExports / removedExports / renderedLength）
 *   outputs: Map<string, string>,     // 产物文件名 → 内容 sha256
 * }>}
 */
export async function collectBuildGraphInProcess(root, opts = {}) {
  const src = path.join(root, 'src').replace(/\\/g, '/')
  const info = new Map()
  const rendered = new Map()
  const outputs = new Map()
  const saved = {}
  const keys = Object.keys(opts.env ?? {})
  for (const k of keys) {
    saved[k] = process.env[k]
    process.env[k] = opts.env[k]
  }
  try {
    await build({
      root,
      configFile: path.join(root, 'vite.config.ts'),
      logLevel: 'silent',
      mode: opts.mode ?? 'production',
      plugins: [
        {
          name: 'mirach-dead-code-graph',
          generateBundle(_options, bundle) {
            for (const id of this.getModuleIds()) info.set(normId(id), slimInfo(this.getModuleInfo(id)))
            for (const out of Object.values(bundle)) {
              if (out.type === 'chunk') {
                for (const [id, m] of Object.entries(out.modules ?? {})) {
                  const { renderedExports, removedExports, renderedLength } = m
                  rendered.set(normId(id), { renderedExports, removedExports, renderedLength })
                }
                outputs.set(out.fileName, createHash('sha256').update(out.code).digest('hex'))
              } else {
                outputs.set(out.fileName, createHash('sha256').update(out.source ?? '').digest('hex'))
              }
            }
          },
        },
      ],
      // cssMinify 关掉只为让输出可读；压缩与否不改模块图
      build: {
        write: false,
        cssMinify: false,
        outDir: path.join(root, 'node_modules/.vite/dead-code-report-out'),
        emptyOutDir: false,
        sourcemap: false,
      },
    })
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k]
      else process.env[k] = saved[k]
    }
  }
  return { src, info, rendered, outputs }
}

const pack = (g) => ({
  src: g.src,
  info: [...g.info].map(([id, v]) => [id, v]),
  rendered: [...g.rendered].map(([id, v]) => [id, v]),
  outputs: [...g.outputs],
})
const unpack = (g) => ({
  src: g.src,
  info: new Map(g.info),
  rendered: new Map(g.rendered),
  outputs: new Map(g.outputs),
})

export async function collectBuildGraph(root, opts = {}) {
  if (process.env.MIRACH_GRAPH_IN_PROCESS) return collectBuildGraphInProcess(root, opts)
  const outFile = path.join(os.tmpdir(), `mirach-build-graph-${process.pid}-${Date.now()}.json`)
  execFileSync(
    process.execPath,
    [SELF, '--child', root, opts.mode ?? 'production', JSON.stringify(opts.env ?? {}), outFile],
    { stdio: ['ignore', 'ignore', 'inherit'], maxBuffer: 1 << 28 },
  )
  const g = unpack(JSON.parse(readFileSync(outFile, 'utf8')))
  rmSync(outFile, { force: true })
  return g
}

if (process.argv[2] === '--child') {
  const [, , , root, mode, envJson, outFile] = process.argv
  const g = await collectBuildGraphInProcess(root, { mode, env: JSON.parse(envJson) })
  writeFileSync(outFile, JSON.stringify(pack(g)))
}
