/**
 * 「网关 → 远程更新」子页（hermes `gateway-settings.tsx` 的
 * `GatewayManagedUpdates` + `app/settings/managed-updates-section.tsx` 的宿主
 * 移植，2026-12-02）。
 *
 * 上游按子页路由（`subpage === 'managed-updates'`）渲染这个页面：支持的桌面
 * 主进程才显示，否则空态说明不可用；有 SSH 连接才渲染逐连接更新行，没有则
 * 引导去「已保存的连接」添加。
 *
 * 宿主现状：`connections.updateManaged` 尚未接（见 store 头注释）→
 * `managedUpdatesSupported()` false，本页如实显示"不可用"；SSH 连接的更新
 * 目前要在远端机器上做。引擎接上后本页与 store 即可工作。
 */
import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'

import { Button } from '@/hermes-mirror/components/ui/button'
import {
  EmptyState,
  ListRow,
  Pill,
  SectionHeading,
  SettingsContent,
  SettingsSkeleton,
} from '@/hermes-mirror/app/settings/primitives'
import { I18nProvider, useI18n } from '@/hermes-mirror/i18n'
import { hostLocale } from '@/components/panes/plugin-pane'
import { refreshConnectionsRegistry } from '@/hermes-shim/store/connections'
import { $connectionsRegistry } from '@/hermes-shim/store/connections'
import {
  $managedUpdates,
  managedUpdatesSupported,
  type ManagedUpdateState,
  runManagedUpdate,
} from '@/hermes-shim/store/managed-updates'
import { Download, Loader2 } from '@/lib/icons'

function stateTone(state: ManagedUpdateState | undefined): 'muted' | 'primary' | 'warn' {
  if (!state || state.status === 'idle') return 'muted'
  if (state.status === 'updating' || state.status === 'updated') return 'primary'
  return 'warn'
}

function sshTarget(connection: { host?: null | string; user?: null | string }): string | null {
  if (!connection.host) return null
  return connection.user ? `${connection.user}@${connection.host}` : connection.host
}

/** 逐连接更新驱动（上游 #95942 的渲染层单元：单次在途状态 + 回执）。 */
export function ManagedUpdatesSection() {
  const { t } = useI18n()
  const m = t.settings.managedUpdates
  const registry = useStore($connectionsRegistry)
  const states = useStore($managedUpdates)
  const sshConnections = (registry?.connections ?? []).filter((connection) => connection.kind === 'ssh')

  // fail closed：没有事务桥 / 没有 SSH 安装 → 不渲染（外层给空态说明）。
  if (!managedUpdatesSupported() || sshConnections.length === 0) return null

  const statusLabel = (state: ManagedUpdateState | undefined): null | string => {
    switch (state?.status) {
      case 'failed':
        return m.failed
      case 'partial':
        return m.partial
      case 'refused':
        return state.alreadyRunning ? m.alreadyRunning : m.refused
      case 'updated':
        return m.updated
      case 'updating':
        return m.updating
      default:
        return null
    }
  }

  const receiptLine = (state: ManagedUpdateState): null | string => {
    if (!state.receipt) return null
    const parts = [m.receipt(state.receipt.correlationId.slice(0, 8), state.receipt.outcome)]
    if (state.receipt.preVersion && state.receipt.postVersion) {
      parts.push(m.receiptVersions(state.receipt.preVersion, state.receipt.postVersion))
    }
    if (state.receipt.stopReason) parts.push(state.receipt.stopReason)
    return parts.join(' · ')
  }

  return (
    <section className="mt-8">
      <SectionHeading icon={Download} page title={m.title} />
      <p className="mb-1 text-[length:var(--conversation-caption-font-size)] leading-(--conversation-caption-line-height) text-(--ui-text-tertiary)">
        {m.intro}
      </p>
      <div className="grid gap-1">
        {sshConnections.map((connection) => {
          const state = states[connection.id]
          const updating = state?.status === 'updating'
          const label = statusLabel(state)
          const receipt = state ? receiptLine(state) : null
          const restored = state?.scopes.filter((scope) => scope.restored).map((scope) => scope.profile) ?? []
          const unrestored = state?.scopes.filter((scope) => !scope.restored) ?? []

          return (
            <ListRow
              action={
                updating ? (
                  <Button disabled size="sm" variant="secondary">
                    <Loader2 className="animate-spin" /> {m.updating}
                  </Button>
                ) : (
                  <Button onClick={() => void runManagedUpdate(connection.id)} size="sm">
                    <Download /> {m.update}
                  </Button>
                )
              }
              below={
                state && (updating || state.message || receipt || state.scopes.length > 0) ? (
                  <div className="mt-1 grid gap-1 text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
                    {updating ? <p>{m.progress}</p> : null}
                    {!updating && state.message ? <p>{state.message}</p> : null}
                    {receipt ? <p className="font-mono text-[0.68rem]">{receipt}</p> : null}
                    {!updating && restored.length > 0 ? <p>{m.scopesRestored(restored.join(', '))}</p> : null}
                    {!updating &&
                      unrestored.map((scope) => (
                        <p key={scope.profile}>{m.scopeNotRestored(scope.profile, scope.error ?? m.failed)}</p>
                      ))}
                  </div>
                ) : null
              }
              description={sshTarget(connection) ?? m.sshConnection}
              key={connection.id}
              title={
                <span className="flex items-center gap-2">
                  <span>{connection.label}</span>
                  {label ? <Pill tone={stateTone(state)}>{label}</Pill> : null}
                </span>
              }
            />
          )
        })}
      </div>
    </section>
  )
}

export function ManagedUpdatesSettings() {
  return (
    <I18nProvider initialLocale={hostLocale()}>
      <ManagedUpdatesPage />
    </I18nProvider>
  )
}

function ManagedUpdatesPage() {
  const { t } = useI18n()
  const registry = useStore($connectionsRegistry)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const supported = managedUpdatesSupported()

  useEffect(() => {
    if (!supported) {
      setLoading(false)
      return
    }
    let active = true
    void refreshConnectionsRegistry()
      .catch(() => {
        if (active) setFailed(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [supported])

  if (supported && loading) {
    return <SettingsSkeleton sections={[{ heading: true, rows: 3 }]} />
  }

  const hasSsh = registry?.connections.some((connection) => connection.kind === 'ssh')

  return (
    <SettingsContent>
      {supported && !failed && hasSsh ? (
        <ManagedUpdatesSection />
      ) : (
        <EmptyState
          description={
            !supported
              ? t.settings.subpages.gatewayManagedUpdatesUnavailable
              : failed
                ? t.settings.gateway.failedLoad
                : t.settings.subpages.gatewayManagedUpdatesEmpty
          }
          title={t.settings.managedUpdates.title}
        />
      )}
    </SettingsContent>
  )
}
