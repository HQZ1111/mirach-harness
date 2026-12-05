/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface WebhookRoute {
    created_at: null | string;
    deliver: string;
    deliver_only: boolean;
    description: string;
    enabled: boolean;
    events: string[];
    name: string;
    prompt: string;
    secret_set: boolean;
    signature: null | WebhookSignature;
    skills: string[];
    url: string;
}
export type WebhookSignature = 'generic' | 'github' | 'gitlab' | 'linear';
export interface WebhooksResponse {
    base_url: string;
    enabled: boolean;
    subscriptions: WebhookRoute[];
}
export interface WebhookCreatePayload {
    deliver?: string;
    deliver_chat_id?: string;
    deliver_only?: boolean;
    description?: string;
    events?: string[];
    name: string;
    prompt?: string;
    signature?: WebhookSignature;
    skills?: string[];
}
export interface WebhookCreateResponse extends WebhookRoute {
    secret: string;
}
export interface WebhookEnableResponse {
    enabled: true;
    needs_restart: boolean;
    ok: boolean;
    platform: 'webhook';
    restart_action?: string;
    restart_error?: string;
    restart_pid?: null | number;
    restart_started?: boolean;
}
