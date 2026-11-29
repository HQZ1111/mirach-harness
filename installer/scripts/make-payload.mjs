// 生成安装器的随包 payload（`installer/src-tauri/payload/MirachHarness.zip`）。
//
// 用法（在 installer/ 目录）：node scripts/make-payload.mjs
//
// 内容 = 主仓 release 构建的**应用配置**（`mirach-harness.exe` 改名成
// `Mirach Harness.exe` + `bundled/` 随包资源）。zip 内的布局就是目标安装目录
// `%LOCALAPPDATA%\MirachHarness\app` 的布局——Tauri 的 `resource_dir()` 在
// Windows 上等于 exe 所在目录，主应用按 `<exe>/bundled/...` 找随包技能/扩展
// （见主仓 `pi_bundled.rs`），所以两件东西必须在 zip 根上。
//
// 打包用系统 `tar.exe`（bsdtar；`-a` 按扩展名自动选 zip），与主仓解包侧同一个
// 决定：不引新依赖、不自写 zip。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const installer = path.resolve(here, '..')
const repo = path.resolve(installer, '..')

const releaseExe = path.join(repo, 'src-tauri', 'target', 'release', 'mirach-harness.exe')
const bundledDir = path.join(repo, 'src-tauri', 'bundled')
const staging = path.join(installer, 'src-tauri', 'payload')
const zip = path.join(staging, 'MirachHarness.zip')

for (const [label, p] of [['release 可执行文件', releaseExe], ['随包资源目录', bundledDir]]) {
  if (!fs.existsSync(p)) {
    console.error(`缺少${label}：${p}\n先在主仓跑：cargo build --release（或 npx tauri build 的 cargo 阶段）`)
    process.exit(1)
  }
}

fs.rmSync(staging, { recursive: true, force: true })
fs.mkdirSync(staging, { recursive: true })
const appDir = path.join(staging, 'app')
fs.mkdirSync(appDir, { recursive: true })
fs.copyFileSync(releaseExe, path.join(appDir, 'Mirach Harness.exe'))
fs.cpSync(bundledDir, path.join(appDir, 'bundled'), { recursive: true })

// -a = 按目标扩展名选格式（.zip → zip）；-C 变换根目录，确保 zip 内没有外层 app/
// **必须用 Windows 自带的 bsdtar**（`C:\Windows\System32\tar.exe`）：Git Bash 的
// /usr/bin/tar 是 MSYS GNU tar，会把 `G:\...` 当远程主机名报 "Cannot connect to G:"。
const tarBin =
  process.platform === 'win32' && fs.existsSync('C:\\Windows\\System32\\tar.exe')
    ? 'C:\\Windows\\System32\\tar.exe'
    : 'tar'
execFileSync(tarBin, ['-a', '-c', '-f', zip, '-C', appDir, '.'], { stdio: 'inherit' })
const size = fs.statSync(zip).size
console.log(`payload 就绪：${zip}（${(size / 1024 / 1024).toFixed(1)} MB）`)

// 另拷一份到 `src-tauri/target/release/payload/`：`tauri build --no-bundle` 不会
// 把 bundle.resources 铺到 exe 旁，而运行时 `resource_dir()` 在 Windows 上就是
// exe 所在目录——没有这份，`payload` stage 会如实报"安装包不完整"。
const releaseDir = path.join(installer, 'src-tauri', 'target', 'release')
if (fs.existsSync(releaseDir)) {
  const dest = path.join(releaseDir, 'payload')
  fs.mkdirSync(dest, { recursive: true })
  fs.copyFileSync(zip, path.join(dest, 'MirachHarness.zip'))
  console.log(`payload 已拷到 exe 旁：${dest}`)
} else {
  console.warn('target/release 还不存在（先跑一次 tauri build），跳过 exe 旁拷贝')
}
