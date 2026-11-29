import { cn } from '@/lib/utils'

const assetPath = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`

/**
 * 品牌徽标（宿主版，安装浮层用）。
 *
 * hermes 的 `components/brand-mark.tsx` 是明暗两张 nous-girl PNG + `@/themes`
 * 的 renderedMode；宿主品牌是 Mirach，明暗同一张 `/brand/logo.png`
 * （圆角/底色由位图自带）。用法与上游一致：`<BrandMark className="size-11" />`。
 */
export function BrandMark({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span className={cn('inline-flex size-14 shrink-0 items-center justify-center', className)} {...props}>
      <img alt="" className="size-full object-contain" src={assetPath('brand/logo.png')} />
    </span>
  )
}
