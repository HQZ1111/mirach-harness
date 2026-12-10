/** 产物页的宿主焦点：哪一页签、选中哪条生成物。
 *  生成物注册表已收敛到镜像 `$artifactRegistry`（hermes 唯一真相）；
 *  这里只存页面选择，不存数据。 */
import { atom } from 'nanostores'

export type ArtifactsTab = 'code' | 'library'

export const $artifactsPage = atom<{ id: null | string; tab: ArtifactsTab }>({ id: null, tab: 'library' })

export function showArtifact(id: string): void {
  $artifactsPage.set({ id, tab: 'code' })
}
