// 上游 @hermes/plugin-sdk 的门面：整份来自镜像（逐字复制，@/ 已改写）。
// 宿主专有的 sdk 组件文件保留在本目录，供尚未对齐的调用点使用。
export * from '@/hermes-mirror/sdk/index'

// 宿主 host 覆盖镜像的 gateway 版本（镜像 host.request 依赖 hermes $connection，
// 宿主没有 → 名册/群聊全部 “Hermes gateway unavailable”；host.ts 才是宿主真相）。
export { host } from './host'
