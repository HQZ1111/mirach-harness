import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// mirach-harness：布局骨架试验田（flexlayout-react 路线）。
// 端口用 1430，避免和主工程 MIRACH 的 1420 dev server 撞车。

const root = fileURLToPath(new URL('.', import.meta.url))

// emojibase 资源（hermes vite.config.ts `hermes:emojibase-assets` 的同款移植，
// 2026-11-28 为表情反应/`:shortcode:` 补全移植）：frimousse 的 emoji picker
// 运行期抓 `<emojibaseUrl>/<locale>/data.json`，默认指向 CDN——桌面端必须
// 离线可用，所以把随包的 emojibase-data 挂在稳定本地路径：dev 走中间件，
// build 出资产。只发一个 locale 实际需要的三个文件（zh 界面 + en 兜底）。
const emojibaseDir = path.resolve(root, 'node_modules/emojibase-data')
const EMOJIBASE_PATH = /^[a-z-]+\/(data|messages|shortcodes\/emojibase)\.json$/

const emojibaseAssets = () => ({
  name: 'mirach:emojibase-assets',
  configureServer(server: {
    middlewares: {
      use: (
        route: string,
        handler: (req: { url?: string }, res: unknown, next: () => void) => void,
      ) => void
    }
  }) {
    server.middlewares.use('/emojibase', (req, res, next) => {
      const rel = (req.url ?? '').split('?')[0]!.replace(/^\/+/, '')
      if (!EMOJIBASE_PATH.test(rel)) return next()
      fs.readFile(path.join(emojibaseDir, rel), (err, buf) => {
        if (err) return next()
        const r = res as {
          setHeader: (k: string, v: string) => void
          end: (b: Buffer) => void
        }
        r.setHeader('Content-Type', 'application/json')
        r.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        r.end(buf)
      })
    })
  },
  generateBundle(this: {
    emitFile: (asset: { type: 'asset'; fileName: string; source: Buffer }) => void
  }) {
    for (const rel of [
      'zh/data.json',
      'zh/messages.json',
      'zh/shortcodes/emojibase.json',
      'en/data.json',
      'en/messages.json',
      'en/shortcodes/emojibase.json',
    ]) {
      this.emitFile({
        type: 'asset',
        fileName: `emojibase/${rel}`,
        source: fs.readFileSync(path.join(emojibaseDir, rel)),
      })
    }
  },
})



export default defineConfig({
  plugins: [react(), tailwindcss(), emojibaseAssets()],
  clearScreen: false,
  resolve: {
    // 注意：字符串 alias 用 `importee.replace(find, replacement)` 语义——
    // '@hermes/shared' 前缀匹配 '@hermes/shared/color' 会拼出
    // `.../shared/index.ts/color`（2026-12-02 实机白屏根因）。裸名与子路径
    // 必须用**锚定正则**区分，null 见下。
    alias: [
      { find: '@hermes/plugin-sdk', replacement: fileURLToPath(new URL('./src/sdk/index.ts', import.meta.url)) },
      { find: /^@hermes\/shared$/, replacement: fileURLToPath(new URL('./src/shared/index.ts', import.meta.url)) },
      { find: /^@hermes\/shared\/(.*)$/, replacement: fileURLToPath(new URL('./src/shared/', import.meta.url)) + '$1' },
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      { find: 'react-router', replacement: fileURLToPath(new URL('./src/hermes-shim/react-router.ts', import.meta.url)) }
    ]
  },
  server: {
    host: '127.0.0.1',
    port: 1430,
    strictPort: true,
    // src-tauri 的编译产物（target/**）不归前端 watcher 管——cargo 链接
    // 锁住 mirach_harness.exe 时 chokidar 会 EBUSY 整个 vite 死掉
    // （规矩 8 的 tauri dev 形态），tauri dev 的 Rust 重编由 CLI 自己管。
    // crates/** 同理：N1 的 agent-protocol 有自己的 target/**，cargo 锁
    // build_script_build-*.exe 时同样 EBUSY 杀死 vite（2026-10-14 实锤）。
    // .rpi/** 与根目录 *.log（2026-11-28）：引擎在本会话 cwd 落盘
    // （sessions/*.jsonl、*.jsonl.lock）**每轮对话都在写**——HMR 把这类
    // 变更喂给 @tailwindcss/vite 的 hotUpdate，后者对"带 vite 模块的非
    // js/css 文件"直接发 `{type:'full-reload'}`（实锤：发消息后页面自己
    // 刷新、用户报"发送消息后没显示、软件自己重启"）。这些路径与前端
    // 模块图无关，不 watch。
    watch: {
      ignored: [
        '**/src-tauri/**',
        '**/crates/**',
        '**/.rpi/**',
        '**/*.log',
        // installer/**（hermes bootstrap-installer 整体移植，2026-11-29）：
        // 第二个 Tauri 应用的 node_modules/dist/src-tauri/target——不 ignore
        // 会让主开发服务器的 watcher 跟着它抖动（EBUSY / 无意义全量 reload）。
        '**/installer/**'
      ]
    }
  }
})
