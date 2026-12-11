/**
 * 转录滚动锚（Robrix `src/home/scroll_anchors.rs` 的逐段移植，2026-12-11）。
 *
 * 目的与原版一致：更新前记下**视口里真实存在的条目**及其屏幕偏移，更新后
 * 在新列表里按稳定 key 重新找到它们，把列表钉回原来的位置；这样
 * prepend/展开/工具输出长高都不会把阅读位顶走。
 *
 * 与原版的对应关系：
 * - Robrix 的 item = timeline 事件（event id）；宿主 item = 消息根
 *   （`data-message-id`）与消息内的工作段（`aui_work-segment`）。只锚消息
 *   根不够：一条 assistant 消息可能包含上千像素的工具输出，展开/收起发生
 *   在同一消息内部时消息顶不动（实测阅读位仍会跳），所以工作段也入锚；
 * - Robrix 的 `drawn_slot(index)` = 列表上次绘制的槽位，宿主直接读 DOM
 *   `getBoundingClientRect()`（只对已渲染条目）；
 * - Robrix 的 `Arc::ptr_eq` 页副本判定 = 宿主消息对象引用相等
 *   （`sameObjectAt`；工作段没有对象，一律视作“同一对象”）；
 * - `ItemLayout`（分组/紧凑）= 宿主的 `data-slot`（布局变了就不再算
 *   “按原样绘制”）。
 *
 * 保留原版的全部关键纪律：只取有显示高度的可见条目（全零高度留一个
 * 最佳离屏锚）、三处搜索、页副本丢弃、保序子序列、pin 跳过布局变了的锚。
 */

/** 搜索半径：先在等量位移附近找，再在 ±NEARBY 内找，最后全表（原版同值）。 */
const NEARBY = 64;
/** 跟随“锚上方还有多少条被换掉的事件”的下钻上限（原版同值）。 */
const MAX_REPLACED = 64;

/** 一个可锚条目：消息根 `m:<messageId>` 或工作段 `s:<messageId>:<序号>`。 */
export interface AnchorItem {
  el: HTMLElement;
  key: string;
  layout: string;
}

export interface ScrollAnchor {
  key: string;
  index: number;
  scrollOffset: number;
  hadNonzeroHeight: boolean;
  layout: string;
}

export interface AnchorsViewport {
  viewportRect: DOMRect;
  scrollTop: number;
  items: readonly AnchorItem[];
}

export interface AnchorsSource {
  /** 当前已渲染的锚候选，DOM 顺序。 */
  items: () => readonly AnchorItem[];
  scrollTop: () => number;
  viewportRect: () => DOMRect;
}

/** 从 DOM 收集锚候选（DOM 顺序：消息根在前、其内部工作段在后）。 */
export function collectAnchorItems(viewport: HTMLElement): AnchorItem[] {
  const items: AnchorItem[] = [];
  const roots = viewport.querySelectorAll<HTMLElement>("[data-message-id]");
  for (const root of roots) {
    const messageId = root.dataset.messageId;
    if (!messageId) continue;
    items.push({
      el: root,
      key: `m:${messageId}`,
      layout: root.dataset.slot ?? "",
    });
    const segments = root.querySelectorAll<HTMLElement>(
      '[data-slot="aui_work-segment"]',
    );
    segments.forEach((segment, index) => {
      items.push({ el: segment, key: `s:${messageId}:${index}`, layout: "segment" });
    });
  }
  return items;
}

/** 按 key 找元素（恢复旧锚用）。`orphan:` 前缀是旧的轮锚格式。 */
export function findAnchorElement(
  root: ParentNode,
  key: string,
): HTMLElement | null {
  const normalized = key.startsWith("orphan:") ? key.slice("orphan:".length) : key;
  if (normalized.startsWith("s:")) {
    const rest = normalized.slice(2);
    const sep = rest.indexOf(":");
    if (sep < 0) return null;
    const messageId = rest.slice(0, sep);
    const index = Number(rest.slice(sep + 1));
    const message = root.querySelector<HTMLElement>(
      `[data-message-id="${CSS.escape(messageId)}"]`,
    );
    if (!message || !Number.isFinite(index)) return null;
    return (
      message.querySelectorAll<HTMLElement>('[data-slot="aui_work-segment"]')[index] ??
      null
    );
  }
  if (normalized.startsWith("m:")) {
    return root.querySelector<HTMLElement>(
      `[data-message-id="${CSS.escape(normalized.slice(2))}"]`,
    );
  }
  // 旧格式：直接是消息 id（开轮 user 消息）。
  return root.querySelector<HTMLElement>(
    `[data-message-id="${CSS.escape(normalized)}"]`,
  );
}

export class TranscriptAnchors {
  private anchors: ScrollAnchor[];
  private listPosition: [number, number];

  private constructor(anchors: ScrollAnchor[], listPosition: [number, number]) {
    this.anchors = anchors;
    this.listPosition = listPosition;
  }

  private static findIndexByKey(keys: readonly string[], key: string, start = 0): number {
    for (let i = start; i < keys.length; i++) {
      if (keys[i] === key) return i;
    }
    return -1;
  }

  private static indexMap(keys: readonly string[]): Map<string, number> {
    const map = new Map<string, number>();
    keys.forEach((key, i) => {
      if (!map.has(key)) map.set(key, i);
    });
    return map;
  }

  /** 从当前 DOM 捕获锚。`keys` 是这一帧的完整 key 序（DOM 只含其中一段）。 */
  static capture(source: AnchorsSource, keys: readonly string[]): TranscriptAnchors {
    const viewportRect = source.viewportRect();
    const scrollTop = source.scrollTop();
    const indexOf = TranscriptAnchors.indexMap(keys);
    const items = source.items();
    const visible = items.filter((item) => {
      const rect = item.el.getBoundingClientRect();
      return rect.bottom > viewportRect.top + 1 && rect.top < viewportRect.top + viewportRect.height;
    });
    if (visible.length === 0) {
      return TranscriptAnchors.atListPosition(source, keys);
    }
    const maxEvents = visible.length + 1;
    const anchors: ScrollAnchor[] = [];
    let bestOffScreen: ScrollAnchor | null = null;
    let numEvents = 0;
    for (const item of items) {
      if (numEvents >= maxEvents) break;
      const index = indexOf.get(item.key);
      if (index === undefined) continue;
      numEvents += 1;
      const rect = item.el.getBoundingClientRect();
      const anchor: ScrollAnchor = {
        key: item.key,
        index,
        scrollOffset: rect.top - viewportRect.top,
        hadNonzeroHeight: rect.height > 0,
        layout: item.layout,
      };
      const intersects =
        rect.bottom > viewportRect.top &&
        rect.top < viewportRect.top + viewportRect.height;
      if (anchor.hadNonzeroHeight && intersects) {
        anchors.push(anchor);
      } else if (
        rect.bottom > viewportRect.top &&
        (bestOffScreen === null ||
          (!bestOffScreen.hadNonzeroHeight && anchor.hadNonzeroHeight))
      ) {
        bestOffScreen = anchor;
      }
    }
    if (anchors.length === 0 && bestOffScreen) anchors.push(bestOffScreen);
    return new TranscriptAnchors(anchors, [firstVisibleIndex(source, keys, indexOf), scrollTop]);
  }

  /** 返回当前应保位的锚；没有保存值就从 DOM 捕获（原版 `take`）。 */
  static take(
    saved: TranscriptAnchors | null,
    source: AnchorsSource,
    keys: readonly string[],
  ): TranscriptAnchors {
    return saved ? saved.followList(source, keys) : TranscriptAnchors.capture(source, keys);
  }

  /** 列表第一项（无论在不在视口）作为唯一锚（原版 `at_list_position`）。 */
  static atListPosition(source: AnchorsSource, keys: readonly string[]): TranscriptAnchors {
    const viewportRect = source.viewportRect();
    const scrollTop = source.scrollTop();
    const indexOf = TranscriptAnchors.indexMap(keys);
    for (const item of source.items()) {
      const index = indexOf.get(item.key);
      if (index === undefined) continue;
      const rect = item.el.getBoundingClientRect();
      return new TranscriptAnchors(
        [{
          key: item.key,
          index,
          scrollOffset: rect.top - viewportRect.top,
          hadNonzeroHeight: rect.height > 0,
          layout: item.layout,
        }],
        [index, scrollTop],
      );
    }
    return new TranscriptAnchors([], [0, scrollTop]);
  }

  /** 跟着更新之间的滚动移动锚；首可见项被程序换掉则退回 `atListPosition`。 */
  followList(source: AnchorsSource, keys: readonly string[]): TranscriptAnchors {
    const [firstIndex, scroll] = this.listPosition;
    const indexOf = TranscriptAnchors.indexMap(keys);
    const firstVisible = firstVisibleIndex(source, keys, indexOf);
    if (firstVisible !== firstIndex) {
      return TranscriptAnchors.atListPosition(source, keys);
    }
    const scrolled = source.scrollTop() - scroll;
    for (const anchor of this.anchors) anchor.scrollOffset += scrolled;
    this.listPosition[1] += scrolled;
    return this;
  }

  /**
   * 在新 key 序列里重新找到锚。找不到的丢；互相越过的丢；prepend 的一页
   * 里被换成副本的锚（还有别的锚时）也丢。返回是否有锚移动。
   */
  refind(
    oldKeys: readonly string[],
    newKeys: readonly string[],
    addedAtFront: boolean,
    sameObjectAt: (oldIndex: number, newIndex: number) => boolean,
  ): boolean {
    const isAt = (index: number, key: string): boolean => newKeys[index] === key;
    const lenChange = newKeys.length - oldKeys.length;
    let lastMove = lenChange;
    const numAnchors = this.anchors.length;
    const oldIndices: number[] = [];
    const kept: ScrollAnchor[] = [];
    for (const anchor of this.anchors) {
      const candidates = [0, lastMove, lenChange]
        .map((change) => anchor.index + change)
        .filter((index) => index >= 0 && index < newKeys.length);
      let newIndex = candidates.find((index) => isAt(index, anchor.key));
      if (newIndex === undefined) {
        const from = Math.max(0, anchor.index - NEARBY);
        const to = Math.min(newKeys.length, anchor.index + NEARBY);
        for (let i = from; i < to; i++) {
          if (isAt(i, anchor.key)) {
            newIndex = i;
            break;
          }
        }
      }
      if (newIndex === undefined) {
        const found = TranscriptAnchors.findIndexByKey(newKeys, anchor.key);
        if (found >= 0) newIndex = found;
      }
      if (newIndex === undefined) continue;
      lastMove = newIndex - anchor.index;
      oldIndices.push(anchor.index);
      anchor.index = newIndex;
      kept.push(anchor);
    }
    this.anchors = kept;

    if (addedAtFront && lenChange > 0 && this.anchors.length > 0) {
      const isPageCopy = this.anchors.map((anchor, i) => {
        const old = oldIndices[i]!;
        const movedIntoPage = anchor.index - old < lenChange;
        if (!movedIntoPage) return false;
        if (sameObjectAt(old, anchor.index)) return false;
        return !stillAboveSameEvent(oldKeys, newKeys, old, anchor.index, sameObjectAt);
      });
      if (isPageCopy.includes(false)) {
        const keepFlags = isPageCopy;
        this.anchors = this.anchors.filter((_, i) => !keepFlags[i]);
        for (let i = keepFlags.length - 1; i >= 0; i--) {
          if (keepFlags[i]) oldIndices.splice(i, 1);
        }
      }
    }

    const moved =
      this.anchors.length < numAnchors ||
      this.anchors.some((anchor, i) => anchor.index !== oldIndices[i]);
    keepAnchorsInOrder(this.anchors, oldIndices);
    return moved;
  }

  /**
   * 返回列表应从哪里开始才能把这些锚钉住：`[index, scrollOffset]`。
   * 只认布局仍与绘制时一致的锚；否则退第一个锚。
   */
  pin(keys: readonly string[], layoutAt: (key: string) => string): [number, number] | null {
    const laidOutAsDrawn = this.anchors.filter(
      (anchor) => anchor.hadNonzeroHeight && layoutAt(anchor.key) === anchor.layout,
    );
    // **优先首个“顶在视口顶或以下”的锚**：宿主的工作段是向下展开的，
    // 段顶不动、段内下方内容却整体下移；锚在段顶（负偏移）只会钉住段顶，
    // 阅读位仍跳。选视口顶以下的第一个锚才是用户正在看的那一行（Robrix
    // 的组展开分支同样改钉 range.end 而不是组顶）。
    const atOrBelowTop = laidOutAsDrawn.find((anchor) => anchor.scrollOffset >= 0);
    const chosen = atOrBelowTop ?? laidOutAsDrawn[0] ?? this.anchors[0];
    return chosen ? [chosen.index, chosen.scrollOffset] : null;
  }

  /** 记住列表现在的位置，之后只把后续滚动算进来（原版 `remember_list_position`）。 */
  rememberListPosition(source: AnchorsSource, keys: readonly string[]): void {
    const indexOf = TranscriptAnchors.indexMap(keys);
    this.listPosition = [firstVisibleIndex(source, keys, indexOf), source.scrollTop()];
  }

  static targetScrollTop(
    anchor: [number, number],
    el: HTMLElement,
    viewportRect: DOMRect,
    scrollTop: number,
    max: number,
  ): number {
    const [, offset] = anchor;
    const delta = el.getBoundingClientRect().top - viewportRect.top - offset;
    return Math.min(max, Math.max(0, scrollTop + delta));
  }
}

/** 首个“可见或跨过视口顶”的条目在 `keys` 中的下标（原版 `first_id` 语义）。 */
function firstVisibleIndex(
  source: AnchorsSource,
  keys: readonly string[],
  indexOf: Map<string, number>,
): number {
  const vpTop = source.viewportRect().top;
  for (const item of source.items()) {
    if (item.el.getBoundingClientRect().bottom <= vpTop + 1) continue;
    const index = indexOf.get(item.key);
    if (index !== undefined) return index;
  }
  return 0;
}

/** 锚条目后面的第一个条目仍是同一个且是同一个对象 = 它只是被替换，不是页副本。 */
function stillAboveSameEvent(
  oldKeys: readonly string[],
  newKeys: readonly string[],
  oldIndex: number,
  newIndex: number,
  sameObjectAt: (oldIndex: number, newIndex: number) => boolean,
): boolean {
  for (let n = 0; n < MAX_REPLACED; n++) {
    const nextOld = oldIndex + 1 < oldKeys.length ? oldIndex + 1 : null;
    const nextNew = newIndex + 1 < newKeys.length ? newIndex + 1 : null;
    if (nextOld === null && nextNew === null) return true;
    if (nextOld === null || nextNew === null) return false;
    if (oldKeys[nextOld] !== newKeys[nextNew]) return false;
    if (sameObjectAt(nextOld, nextNew)) return true;
    oldIndex = nextOld;
    newIndex = nextNew;
  }
  return true;
}

/** 丢掉互相越过的锚，保留数量最多的一组仍按顺序的锚（原版 DP 逐行移植）。 */
function keepAnchorsInOrder(anchors: ScrollAnchor[], oldIndices: readonly number[]): void {
  const inOrder = anchors.every((anchor, i) => i === 0 || anchors[i - 1]!.index < anchor.index);
  if (inOrder) return;
  interface Best {
    numAnchors: number;
    totalMoved: number;
    prev: number | null;
  }
  const rank = (b: Best): [number, number] => [b.numAnchors, -b.totalMoved];
  const better = (a: Best, b: Best): boolean => {
    const [an, am] = rank(a);
    const [bn, bm] = rank(b);
    return an !== bn ? an > bn : am > bm;
  };
  const bestEndingAt: Best[] = [];
  for (let i = 0; i < anchors.length; i++) {
    const moved = Math.abs(anchors[i]!.index - oldIndices[i]!);
    let best: Best = { numAnchors: 1, totalMoved: moved, prev: null };
    for (let prev = 0; prev < i; prev++) {
      if (anchors[prev]!.index >= anchors[i]!.index) continue;
      const before = bestEndingAt[prev]!;
      const candidate: Best = {
        numAnchors: before.numAnchors + 1,
        totalMoved: before.totalMoved + moved,
        prev,
      };
      if (better(candidate, best)) best = candidate;
    }
    bestEndingAt.push(best);
  }
  const keep = new Array<boolean>(anchors.length).fill(false);
  let next: number | null = null;
  for (let i = 0; i < anchors.length; i++) {
    if (next === null || bestEndingAt[i]!.numAnchors > bestEndingAt[next]!.numAnchors) next = i;
  }
  while (next !== null) {
    keep[next] = true;
    next = bestEndingAt[next]!.prev;
  }
  let i = 0;
  anchors.splice(0, anchors.length, ...anchors.filter(() => keep[i++] ?? false));
}
