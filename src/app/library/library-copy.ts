import { isBundledLocale, useI18n } from '@/i18n'
import type { BundledLocale } from '@/i18n/types'

import type { ArtifactFilter } from '../artifacts/artifact-utils'

/** The redesigned Library's own words (Figma 1163:17584 "Library — redesign"). Only the redesign
 *  renders them; classic keeps the catalog's `artifacts` strings. The page title is the redesign
 *  overlay's `simplifiedAgents.library`. */
export interface LibraryCopy {
  summary: (items: number, time: null | string) => string
  tabs: Record<ArtifactFilter, string>
  search: Record<ArtifactFilter, string>
  refresh: string
  refreshing: string
  viewAll: string
  columns: { name: string; location: string; path: string; url: string; chat: string }
  range: (start: number, end: number, total: number, tab: ArtifactFilter) => string
  pages: string
  page: (page: number) => string
  previousPage: string
  nextPage: string
  position: (index: number, total: number) => string
  previousImage: string
  nextImage: string
  meta: { chat: string; created: string; path: string }
  copyPath: string
  download: string
  openChat: string
  close: string
  zoomIn: string
  zoomOut: string
  fit: string
  enlarge: string
  imageSource: (type: string, chat: string, when: string) => string
  thumbnails: string
  emptyTitle: string
  emptyDescription: string
  noMatchesTitle: string
  noMatchesDescription: (query: string) => string
  errorTitle: string
  errorDescription: string
  retry: string
  loading: string
  imageUnavailable: string
}

const en: LibraryCopy = {
  summary: (items, time) => `${items} ${items === 1 ? 'item' : 'items'}${time ? ` · Updated ${time}` : ''}`,
  tabs: { all: 'All', image: 'Images', file: 'Files', link: 'Links' },
  search: { all: 'Search library', image: 'Search images', file: 'Search files', link: 'Search links' },
  refresh: 'Refresh',
  refreshing: 'Refreshing',
  viewAll: 'View all',
  columns: { name: 'Name', location: 'Location', path: 'Path', url: 'URL', chat: 'Chat' },
  range: (start, end, total, tab) =>
    `${start}–${end} of ${total} ${{ all: 'items', image: 'images', file: 'files', link: 'links' }[tab]}`,
  pages: 'Pages',
  page: page => `Page ${page}`,
  previousPage: 'Previous page',
  nextPage: 'Next page',
  position: (index, total) => `${index} of ${total}`,
  previousImage: 'Previous image',
  nextImage: 'Next image',
  meta: { chat: 'Chat', created: 'Created', path: 'Path' },
  copyPath: 'Copy path',
  download: 'Download',
  openChat: 'Open chat',
  close: 'Close',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit',
  enlarge: 'Open full size',
  imageSource: (type, chat, when) => `${type} · From “${chat}” · ${when}`,
  thumbnails: 'Images',
  emptyTitle: 'Nothing here yet',
  emptyDescription: 'Images, files and links from your recent chats show up here.',
  noMatchesTitle: 'No matches',
  noMatchesDescription: query => `Nothing here matches “${query}”.`,
  errorTitle: 'The library could not load',
  errorDescription: 'Your chats could not be checked. What was found before is still here.',
  retry: 'Try again',
  loading: 'Loading the library',
  imageUnavailable: 'Image unavailable'
}
const zh: LibraryCopy = {
  summary: (items, time) => `${items} 项${time ? ` · 更新于 ${time}` : ''}`,
  tabs: { all: '全部', image: '图片', file: '文件', link: '链接' },
  search: { all: '搜索资料库', image: '搜索图片', file: '搜索文件', link: '搜索链接' },
  refresh: '刷新',
  refreshing: '正在刷新',
  viewAll: '查看全部',
  columns: { name: '名称', location: '位置', path: '路径', url: 'URL', chat: '对话' },
  range: (start, end, total) => `第 ${start}–${end} 项，共 ${total} 项`,
  pages: '页码',
  page: page => `第 ${page} 页`,
  previousPage: '上一页',
  nextPage: '下一页',
  position: (index, total) => `${index} / ${total}`,
  previousImage: '上一张',
  nextImage: '下一张',
  meta: { chat: '对话', created: '创建时间', path: '路径' },
  copyPath: '复制路径',
  download: '下载',
  openChat: '打开对话',
  close: '关闭',
  zoomIn: '放大',
  zoomOut: '缩小',
  fit: '适应',
  enlarge: '查看原图',
  imageSource: (type, chat, when) => `${type} · 来自“${chat}” · ${when}`,
  thumbnails: '图片',
  emptyTitle: '这里还没有内容',
  emptyDescription: '最近对话中的图片、文件和链接会显示在这里。',
  noMatchesTitle: '没有匹配项',
  noMatchesDescription: query => `没有与“${query}”匹配的内容。`,
  errorTitle: '无法加载资料库',
  errorDescription: '无法检查你的对话。之前找到的内容仍会保留。',
  retry: '重试',
  loading: '正在加载资料库',
  imageUnavailable: '图片不可用'
}
const COPY = { en, zh } as Record<BundledLocale, LibraryCopy>

export function libraryCopy(locale: string): LibraryCopy {
  return COPY[isBundledLocale(locale) ? locale : 'en']
}

export function useLibraryCopy(): LibraryCopy {
  return libraryCopy(useI18n().locale)
}
