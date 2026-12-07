/**
 * 消息表情反应 UI（hermes `assistant-ui/thread/message-reactions.tsx` 的宿主
 * 移植，2026-12-07）：六个 quick tapback +「+」展开完整 picker；已反应的行
 * 在消息下方平铺显示，点自己的表情撤回（再点 chip 同义）。
 *
 * 数据面是本地 store（`message-reactions-store`）——pi 无 message.react，
 * 这里不假装有服务端行。picker 的 emojibase 资源由 vite 插件离线随包
 * （`/emojibase`），从不请求 CDN。
 */
import { EmojiPicker } from 'frimousse'
import { PlusIcon } from 'lucide-react'
import { type FC, type ReactElement, useState } from 'react'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/motion/popover'
import { cn } from '@/lib/utils'

import { QUICK_REACTIONS, messageReactions, useMessageReactions } from '../message-reactions-store'

const EMOJIBASE_URL = './emojibase'

// Slack 式重复配色（按码点稳定取色，虚拟滚动不错位）。
const CELL_TINTS = [
  'hover:bg-emerald-500/15 data-[active]:bg-emerald-500/20',
  'hover:bg-sky-500/15 data-[active]:bg-sky-500/20',
  'hover:bg-amber-500/15 data-[active]:bg-amber-500/20',
  'hover:bg-pink-500/15 data-[active]:bg-pink-500/20',
  'hover:bg-orange-500/15 data-[active]:bg-orange-500/20',
  'hover:bg-violet-500/15 data-[active]:bg-violet-500/20',
] as const

const cellTint = (emoji: string) =>
  CELL_TINTS[(emoji.codePointAt(0) ?? 0) % CELL_TINTS.length]

const FullEmojiPicker: FC<{ onSelect: (emoji: string) => void }> = ({ onSelect }) => (
  <EmojiPicker.Root
    className="flex h-72 w-76 flex-col"
    emojibaseUrl={EMOJIBASE_URL}
    onEmojiSelect={(emoji) => onSelect(emoji.emoji)}
  >
    <EmojiPicker.Search
      autoFocus
      className="mx-1 border-b border-(--ui-stroke-tertiary) bg-transparent px-1 pb-1 text-sm focus:border-(--ui-stroke-secondary) focus:outline-hidden"
      placeholder="搜索表情…"
    />
    <EmojiPicker.Viewport className="relative flex-1">
      <EmojiPicker.Loading className="absolute inset-0 grid place-items-center text-xs text-(--ui-text-tertiary)">
        加载中…
      </EmojiPicker.Loading>
      <EmojiPicker.Empty className="absolute inset-0 grid place-items-center text-xs text-(--ui-text-tertiary)">
        没有匹配的表情
      </EmojiPicker.Empty>
      <EmojiPicker.List
        className="select-none pb-1"
        components={{
          CategoryHeader: ({ category, ...props }) => (
            <div
              className="bg-(--ui-bg-elevated) px-1.5 pt-2 pb-1 text-[0.6875rem] text-(--ui-text-tertiary)"
              {...props}
            >
              {category.label}
            </div>
          ),
          Emoji: ({ emoji, ...props }) => (
            <button
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-md text-lg',
                cellTint(emoji.emoji),
              )}
              {...props}
            >
              {emoji.emoji}
            </button>
          ),
          Row: ({ children, ...props }) => (
            <div className="flex px-1" {...props}>
              {children}
            </div>
          ),
        }}
      />
    </EmojiPicker.Viewport>
  </EmojiPicker.Root>
)

/** action bar 里的表情触发器 + 弹层（受控 open 由调用方的按钮按下驱动）。 */
export const ReactionPicker: FC<{
  messageId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  align?: 'start' | 'end'
  children: ReactElement
}> = ({ messageId, open, onOpenChange, align = 'end', children }) => {
  const [expanded, setExpanded] = useState(false)
  const selected = useMessageReactions(messageId)[0]?.emoji

  const select = (emoji: string) => {
    messageReactions.getState().toggle(messageId, emoji)
    onOpenChange(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) setExpanded(false)
      }}
      side="top"
      align={align}
      sideOffset={6}
      panelRadius={12}
    >
      <PopoverTrigger>{children}</PopoverTrigger>
      <PopoverContent
        className={cn(
          'w-auto p-1 [--popover-surface:var(--ui-bg-elevated)]',
          !expanded && 'flex gap-0.5',
        )}
      >
        {expanded ? (
          <FullEmojiPicker onSelect={select} />
        ) : (
          <>
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={emoji}
                aria-pressed={selected === emoji}
                className={cn(
                  'grid size-8 place-items-center rounded-md text-base transition-colors hover:bg-(--chrome-action-hover)',
                  selected === emoji && 'bg-(--chrome-action-hover)',
                )}
                onClick={() => select(emoji)}
              >
                {emoji}
              </button>
            ))}
            <button
              type="button"
              aria-label="更多表情"
              className="grid size-8 place-items-center rounded-md hover:bg-(--chrome-action-hover)"
              onClick={() => setExpanded(true)}
            >
              <PlusIcon className="size-[var(--size-icon-sm)]" />
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** 消息携带的反应（平铺、无边框；自己的可点撤回）。 */
export const ReactionBadge: FC<{ messageId: string; className?: string }> = ({
  messageId,
  className,
}) => {
  const reactions = useMessageReactions(messageId)
  if (reactions.length === 0) return null
  return (
    <span
      className={cn('flex items-center gap-1 text-[0.8125rem] leading-none', className)}
      data-slot="aui_msg-reactions"
    >
      {reactions.map((reaction) => (
        <button
          key={reaction.emoji}
          type="button"
          aria-label={`撤回 ${reaction.emoji} 反应`}
          title="撤回反应"
          className="cursor-pointer leading-none transition-transform hover:scale-110 active:scale-95"
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            messageReactions.getState().toggle(messageId, reaction.emoji)
          }}
        >
          {reaction.emoji}
        </button>
      ))}
    </span>
  )
}
