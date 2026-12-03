/** 子代理瓦片脸冒烟（SSR）：运行态渲染扫描脸、身份色落到 --wf-face-body。 */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { SubagentCollectionIcon, WorkflowAgentFace } from './face'

describe('WorkflowAgentFace', () => {
  it('运行态渲染扫描表情并带身份色变量', () => {
    const html = renderToStaticMarkup(
      <WorkflowAgentFace avatarIndex={undefined} name="researcher" status="running" color="#6464EF" />,
    )
    expect(html).toContain('class="wf-face')
    expect(html).toContain('data-face-state="scanning"')
    expect(html).toContain('data-expression="pill"')
    expect(html).toContain('--wf-face-body:#6464EF')
  })

  it('无身份色时按名字散列取色', () => {
    const html = renderToStaticMarkup(
      <WorkflowAgentFace avatarIndex={undefined} name="researcher" status="running" />,
    )
    expect(html).toMatch(/--wf-face-body:(#[0-9A-F]{6})/i)
  })

  it('集合图标是中性 idle 脸', () => {
    const html = renderToStaticMarkup(<SubagentCollectionIcon className="size-4" />)
    expect(html).toContain('data-face-state="idle"')
    expect(html).toContain('size-4')
  })
})
