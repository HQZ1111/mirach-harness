/**
 * vitest.config.ts 的 include 列表 → 「哪些测试在门禁里」。
 * include 是逐目录列举的 glob；镜像里不在列表内的 *.test.* 是上游对照用例，从不运行。
 * @returns {(testFile: string) => boolean} 入参是相对仓库根的路径（src/…/x.test.ts）
 */
import path from 'node:path'
import { readFileSync } from 'node:fs'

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

export function loadGateTestMatcher(root) {
  const cfg = readFileSync(path.join(root, 'vitest.config.ts'), 'utf8')
  const at = cfg.indexOf('include: [')
  if (at < 0) throw new Error('vitest.config.ts 里找不到 include: [')
  const block = cfg.slice(at, cfg.indexOf('],', at))
  const res = [...block.matchAll(/'([^']+)'/g)].map((m) => globToRe(m[1]))
  return (file) => res.some((re) => re.test(file))
}
