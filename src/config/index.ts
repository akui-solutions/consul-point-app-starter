// Present only when the app is opened from a public link: a visitor with no
// account, one screen of the app and a session that can do only what that
// view declares.
export interface PublicView {
  key: string;
  route: string;
  // From the link's address, set by the visitor: use them to preselect, never
  // to decide what can be read or written.
  params: Record<string, string>;
  // Where a visitor follows what they sent: trackingUrl() in publicRuntime.ts.
  trackingUrlBase?: string;
}

interface MiniAppParams {
  language?: string;
  theme?: string;
  token?: string;
  apiBaseUrl?: string;
  miniAppId?: string;
  folderId?: string;
  applicationId?: string;
  chatId?: string;
  aiResponseEnabled?: string;
  publicView?: unknown;
}

declare global {
  interface Window {
    MINI_APP_PARAMS?: MiniAppParams;
  }
}

function getUrlParams(): MiniAppParams {
  if (!import.meta.env.DEV) return {};
  const p = new URLSearchParams(window.location.search);
  return {
    language: p.get('language') ?? undefined,
    theme: p.get('theme') ?? undefined,
    token: p.get('token') ?? undefined,
    apiBaseUrl: p.get('apiBaseUrl') ?? undefined,
    miniAppId: p.get('miniAppId') ?? undefined,
    folderId: p.get('folderId') ?? undefined,
    applicationId: p.get('applicationId') ?? undefined,
    chatId: p.get('chatId') ?? undefined,
    // ?publicRoute=/public/booking opens a public view, as a link would.
    publicView: p.get('publicRoute') ? { key: 'dev', route: p.get('publicRoute'), params: {} } : undefined,
  };
}

function getEnvParams(): MiniAppParams {
  if (!import.meta.env.DEV) return {};
  return {
    language: import.meta.env.VITE_DEV_LANGUAGE ?? undefined,
    theme: import.meta.env.VITE_DEV_THEME ?? undefined,
    token: import.meta.env.VITE_DEV_TOKEN ?? undefined,
    apiBaseUrl: import.meta.env.VITE_DEV_API_BASE_URL ?? undefined,
    miniAppId: import.meta.env.VITE_DEV_MINI_APP_ID ?? undefined,
    folderId: import.meta.env.VITE_DEV_FOLDER_ID ?? undefined,
    applicationId: import.meta.env.VITE_DEV_APPLICATION_ID ?? undefined,
    chatId: import.meta.env.VITE_DEV_CHAT_ID ?? undefined,
    publicView: import.meta.env.VITE_DEV_PUBLIC_ROUTE
      ? { key: 'dev', route: import.meta.env.VITE_DEV_PUBLIC_ROUTE, params: {} }
      : undefined,
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// The platform hands it over as is, so it is checked before anything trusts it.
export function toPublicView(value: unknown): PublicView | null {
  if (!isRecord(value) || typeof value.key !== 'string' || typeof value.route !== 'string') return null;
  const params: Record<string, string> = {};
  if (isRecord(value.params)) {
    for (const [name, param] of Object.entries(value.params)) {
      if (typeof param === 'string') params[name] = param;
    }
  }
  return {
    key: value.key,
    route: value.route,
    params,
    ...(typeof value.trackingUrlBase === 'string' && value.trackingUrlBase
      ? { trackingUrlBase: value.trackingUrlBase }
      : {}),
  };
}

// Offline demo: every service answers with invented data and nothing leaves the
// browser. The build scripts force it off, so a packaged app never ships in it.
export const IS_MOCK = import.meta.env.VITE_DEV_MOCK === 'true';

let refreshedToken: string | null = null;

export function setSessionToken(token: string): void {
  refreshedToken = token;
}

export interface AppConfig {
  language: string;
  theme: 'light' | 'dark';
  miniAppId: string;
  folderId: string | null;
  applicationId: string | null;
  chatId: string | null;
  apiBaseUrl: string | null;
  token: string | null;
  syncEnabled: boolean;
  storageKey: string;
  publicView: PublicView | null;
}

export function getConfig(): AppConfig {
  const w = window.MINI_APP_PARAMS ?? {};
  const u = getUrlParams();
  const e = getEnvParams();

  const miniAppId = w.miniAppId ?? u.miniAppId ?? e.miniAppId ?? 'consul-point-app-starter';
  const apiBaseUrl = w.apiBaseUrl ?? u.apiBaseUrl ?? e.apiBaseUrl ?? null;
  const token = refreshedToken ?? w.token ?? u.token ?? e.token ?? null;

  return {
    language: w.language ?? u.language ?? e.language ?? 'es',
    theme: (w.theme ?? u.theme ?? e.theme ?? 'light') as AppConfig['theme'],
    miniAppId,
    folderId: w.folderId ?? u.folderId ?? e.folderId ?? null,
    applicationId: w.applicationId ?? u.applicationId ?? e.applicationId ?? null,
    chatId: w.chatId ?? u.chatId ?? e.chatId ?? null,
    apiBaseUrl,
    token,
    syncEnabled: Boolean(apiBaseUrl && token),
    storageKey: `miniapp_data_${miniAppId}`,
    publicView: toPublicView(w.publicView ?? u.publicView ?? e.publicView),
  };
}
