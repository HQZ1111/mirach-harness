"use client";

import type { ComponentProps } from "react";
import { ArrowUpIcon, CornerDownLeft, Pencil, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { field, ghostButton, mono, paper } from "./surfaces";

export interface QueuedMessage {
  id: string;
  text: string;
}

/** 宿主扩展（最小放宽，2026-11-28 用户："队列的横幅不用，有原生的 ui 就用
 *  ass 原生的"）：文案可注入（上游 en-only，宿主按 zh 显示）+
 *  「立即发送 / 退回来修改」两个行内动作（hermes queueSendNext·queueEdit /
 *  ZCode sendNow·edit 的对偶）。三个字段都不传 = 上游原文与行为。
 *  `running` 传 null = 不渲染运行中胶囊（用户不要那条横幅）。 */
export interface MessageQueueLabels {
  queued?: (count: number) => string;
  sendsWhen?: string;
  remove?: (text: string) => string;
  sendNow?: string;
  edit?: string;
}

export function MessageQueue({
  running,
  queued,
  onCancel,
  onSendNow,
  onEdit,
  labels,
  className,
  ...props
}: Omit<
  ComponentProps<"div">,
  "children" | "running" | "queued" | "onCancel" | "labels"
> & {
  /** 运行中的来源消息文本；null = 不显示运行中胶囊（ID 横幅）。 */
  running: string | null;
  queued: readonly QueuedMessage[];
  onCancel?: (id: string) => void;
  onSendNow?: (id: string) => void;
  onEdit?: (id: string) => void;
  labels?: MessageQueueLabels;
}) {
  return (
    <div
      data-slot="message-queue"
      className={cn("flex w-full max-w-sm flex-col gap-2", className)}

      {...props}
    >
      {running !== null && (
        <div className={cn(paper, "flex items-center gap-2.5 rounded-2xl p-3")}>
          <span className="relative flex size-2 shrink-0">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-blue-500/60 motion-reduce:hidden" />
            <span className="relative inline-flex size-2 rounded-full bg-blue-500 dark:bg-blue-400" />
          </span>
          <span className="text-foreground/90 min-w-0 flex-1 truncate text-[13.5px]">
            {running}
          </span>
          <span className={cn(mono, "text-foreground/35 shrink-0")}>running</span>
        </div>
      )}

      {queued.length > 0 && (
        <div className="flex items-baseline justify-between px-1">
          <span className={cn(mono, "text-foreground/35")}>
            {labels?.queued ? labels.queued(queued.length) : `${queued.length} queued`}
          </span>
          <span className={cn(mono, "text-foreground/35")}>
            {labels?.sendsWhen ?? "sends when this finishes"}
          </span>
        </div>
      )}

      <ul className="flex flex-col gap-1.5">
        {queued.map((message, index) => (
          <li
            key={message.id}
            className={cn(
              field,
              "fade-in slide-in-from-bottom-1 animate-in fill-mode-both flex items-center gap-2.5 rounded-2xl py-2 pr-2 pl-3 duration-300",
            )}
          >
            <span
              className={cn(
                mono,
                "text-foreground/30 w-3 shrink-0 tabular-nums",
              )}
            >
              {index + 1}
            </span>
            <span className="text-foreground/60 min-w-0 flex-1 truncate text-[13.5px]">
              {message.text}
            </span>
            {/* 宿主扩展的两个动作（上游只有 ArrowUp 提示 + ✕ 删除）：
                布局/尺寸沿用同一 ghostButton。 */}
            {onSendNow && (
              <button
                type="button"
                aria-label={labels?.sendNow ?? "Send now"}
                onClick={() => onSendNow(message.id)}
                className={cn(ghostButton, "size-6 shrink-0")}
              >
                <CornerDownLeft className="size-[var(--size-icon-md)]" />
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                aria-label={labels?.edit ?? "Edit"}
                onClick={() => onEdit(message.id)}
                className={cn(ghostButton, "size-6 shrink-0")}
              >
                <Pencil className="size-[var(--size-icon-md)]" />
              </button>
            )}
            <ArrowUpIcon className="text-foreground/25 size-[var(--size-icon-sm)] shrink-0" />
            {onCancel && (
              <button
                type="button"
                aria-label={labels?.remove?.(message.text) ?? `Remove "${message.text}" from the queue`}
                onClick={() => onCancel(message.id)}
                className={cn(ghostButton, "size-6 shrink-0")}
              >
                <XIcon className="size-[var(--size-icon-md)]" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
