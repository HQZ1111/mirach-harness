import './styles.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './app.tsx'
import { watchTheme } from './theme'

// 固定白底（light）：theme.ts 只清掉 .dark / 置 color-scheme，不跟随系统深色。
watchTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
