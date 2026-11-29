import { useStore } from '@nanostores/react'
import { useEffect } from 'react'

import { InstallShell } from './components/install-shell'
import Failure from './routes/failure'
import Progress from './routes/progress'
import Success from './routes/success'
import Welcome from './routes/welcome'
import { $bootstrap, $route, initialize } from './store'

/*
 * App 壳 —— Mirach Harness 安装器。
 *
 * 壳（无标题栏 / 直角 / 左半品牌图 / 右半名字+版本+四屏 / 右上圆形关闭）
 * 见 `components/install-shell.tsx`（用户 2026-11-29 定稿）。
 *
 * Route state lives in a single $route atom — 4 screens, no react-router.
 */
export default function App() {
  const route = useStore($route)
  const bootstrap = useStore($bootstrap)

  useEffect(() => {
    void initialize()
  }, [])

  return (
    <InstallShell>
      {route === 'welcome' && <Welcome />}
      {route === 'progress' && <Progress bootstrap={bootstrap} />}
      {route === 'success' && <Success />}
      {route === 'failure' && <Failure bootstrap={bootstrap} />}
    </InstallShell>
  )
}
