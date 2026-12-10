/**
 * AskCards 的渲染冒烟（node 环境用 react-dom/server）：锁住 clarify 交互件
 * 真的被宿主薄壳装上了——问题文本、选项字母徽标、自由文本行、确认条都在，
 * 且没有任何崩溃（i18n 上下文、Kbd/Textarea 依赖链）。
 *
 * 不测交互（node 无 DOM），交互语义在 `ask-map.test.ts` 与镜像 core 自带
 * 用例里；这里只防"挂载即炸"的回归。
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { AskCards } from '@/components/assistant-ui/ask-cards'
import { askBridge } from '@/components/assistant-ui/ask-bridge'

describe('AskCards', () => {
  beforeEach(() => {
    askBridge.setState({ pending: [] })
    // zustand 的 useStore 在 SSR 下读 getServerSnapshot = getInitialState，
    // 不读当前 state。把 server snapshot 指到实时 state，测试的 setState 才可见。
    askBridge.getInitialState = () => askBridge.getState()
  })

  it('挂起问题渲染 clarify 卡：字母徽标 + 自由文本 + 确认条', () => {
    askBridge.setState({
      pending: [
        {
          id: 'ask-1',
          request: {
            questions: [
              {
                id: 'q-1',
                header: '范围',
                question: '要改哪一层？',
                options: [{ label: '前端' }, { label: '后端', description: '含接口' }],
                multi: false,
              },
            ],
          },
        },
      ],
    })

    const html = renderToStaticMarkup(<AskCards />)

    expect(html).toContain('要改哪一层？')
    expect(html).toContain('范围')
    expect(html).toContain('data-clarify-batch="1"')
    expect(html).toContain('data-clarify-choices="2"')
    expect(html).toContain('前端')
    expect(html).toContain('含接口')
    // 自由文本行（Other）与确认/跳过
    expect(html).toContain('data-clarify-other-row')
    expect(html).toContain('type="submit"')
    expect(html).toContain('跳过')
  })

  it('无选项问题只有自由文本，data-clarify-choices=0', () => {
    askBridge.setState({
      pending: [
        {
          id: 'ask-2',
          request: { questions: [{ question: '补充点什么？', options: [], multi: false }] },
        },
      ],
    })

    const html = renderToStaticMarkup(<AskCards />)

    expect(html).toContain('补充点什么？')
    expect(html).toContain('data-clarify-choices="0"')
    expect(html).toContain('<textarea')
  })

  it('无挂起 = 不渲染', () => {
    expect(renderToStaticMarkup(<AskCards />)).toBe('')
  })
})
