import { clearNativeSession, syncNativeSession } from './native-bridge';

const configuredApi: string = (typeof import.meta.env.PUBLIC_API_BASE_URL === 'string' && import.meta.env.PUBLIC_API_BASE_URL) || 'http://127.0.0.1:8787';
export const API_BASE_URL = configuredApi.replace(/\/+$/, '');
export const BASE_PATH = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
const configuredPublicAppUrl: string = typeof import.meta.env.PUBLIC_APP_URL === 'string' ? import.meta.env.PUBLIC_APP_URL.trim() : '';
export const PUBLIC_APP_URL: string | null = configuredPublicAppUrl
  ? (configuredPublicAppUrl.endsWith('/') ? configuredPublicAppUrl : `${configuredPublicAppUrl}/`)
  : null;
export const STORAGE_NAMESPACE = `little-by-little:${API_BASE_URL}:${BASE_PATH}`;
const sessionKey = `${STORAGE_NAMESPACE}:session`;
export const SESSION_EXPIRED_EVENT = 'little-by-little:session-expired';

// eslint-disable-next-line functional/functional-parameters -- Read the ambient browser session from localStorage.
export function getSession(): string | null {
  // eslint-disable-next-line functional/no-try-statements -- Unavailable browser storage means this device has no readable session.
  try { return localStorage.getItem(sessionKey); } catch { return null; }
}
export function saveSession(token: string) { localStorage.setItem(sessionKey, token); syncNativeSession(token, API_BASE_URL); }
// eslint-disable-next-line functional/functional-parameters -- Sign-out clears the ambient browser session.
export function clearSession() {
  // eslint-disable-next-line functional/no-try-statements -- Browser storage may be unavailable during sign-out.
  try { localStorage.removeItem(sessionKey); } catch { /* Already unavailable. */ }
  clearNativeSession();
}
export function sessionStorageKey(value: string) { return `${STORAGE_NAMESPACE}:${value}`; }

// eslint-disable-next-line functional/no-classes, functional/no-class-inheritance -- Preserve native Error interoperability (instanceof and stack) for failures crossing the browser fetch boundary.
export class ApiError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
  override readonly name = 'ApiError';
}
// eslint-disable-next-line functional/no-throw-statements -- Reject failed fetch, response parsing, and HTTP status outcomes through the browser API error contract.
function apiFailure(message: string, status: number): never { throw new ApiError(message, status); }
// eslint-disable-next-line functional/prefer-immutable-types -- The browser HTTP client returns the native fetch and response parsing completion Promise.
export async function api<T = { ok: boolean }>(path: string, method = 'GET', data?: unknown, token: string | null = getSession()): Promise<T> {
  const headers: Readonly<Record<string, string>> = {
    Accept: 'application/json',
    ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  // eslint-disable-next-line functional/prefer-immutable-types -- Fetch returns the native Response whose body is consumed once at this network boundary.
  let response: Response;
  // eslint-disable-next-line functional/no-try-statements -- Translate fetch and request serialization failures into the browser API error contract.
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { method, headers, body: data === undefined ? undefined : JSON.stringify(data), credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) });
  } catch { return apiFailure('Unable to reach the service. Please try again.', 0); }
  // eslint-disable-next-line functional/prefer-immutable-types -- Decode the HTTP response without changing the caller’s generic JSON shape; this transport value is read only here.
  const result = await response.json().catch(() => apiFailure('The service returned an unexpected response. Please try again.', response.status)) as T & { error?: string };
  void (!response.ok && response.status === 401 && token && token === getSession()
    && (clearSession(), window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))));
  return response.ok ? result : apiFailure(result.error || 'Unable to complete this request. Please try again.', response.status);
}
