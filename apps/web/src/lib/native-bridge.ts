import type { WidgetSummaryPayload } from '@little/shared/widget';

export const NATIVE_ROUTE_EVENT = 'little-native-route';

// eslint-disable-next-line functional/functional-parameters -- Read the ambient Capacitor plugin registry from window.
function widgetBridge(): NativeWidgetBridgePlugin | null {
  return typeof window !== 'undefined' ? window.Capacitor?.Plugins?.WidgetBridge ?? null : null;
}

// eslint-disable-next-line functional/functional-parameters -- Inspect the ambient Capacitor runtime injected by the iOS WebView.
export function isNativeApp(): boolean {
  return typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.() === true;
}

export function syncNativeSession(token: string, apiBaseUrl: string): void {
  const bridge = widgetBridge();
  void (bridge && token && bridge.syncSession({ token, apiBaseUrl }).catch(() => undefined));
}

// eslint-disable-next-line functional/functional-parameters -- Clear the shared iOS Keychain session and widget cache on sign-out.
export function clearNativeSession(): void {
  const bridge = widgetBridge();
  void (bridge && bridge.clearSession().catch(() => undefined));
}

export function syncWidgetSnapshot(summary: WidgetSummaryPayload): void {
  const bridge = widgetBridge();
  // eslint-disable-next-line functional/no-try-statements -- Ignore snapshot serialization or native bridge errors so web UI stays responsive.
  try {
    void (bridge && bridge.saveSnapshot({ snapshotJson: JSON.stringify(summary) }).catch(() => undefined));
  } catch { /* Native widget sync is best-effort. */ }
}

function parseRouteHash(hash: string): string | null {
  return hash.startsWith('#route=') ? hash.slice('#route='.length).trim().toLowerCase() || null : null;
}

export function subscribeNativeRoute(onRoute: (route: string) => void): () => void {
  // eslint-disable-next-line functional/no-conditional-statements, functional/functional-parameters -- No DOM listeners exist outside the browser runtime; return a no-op cleanup callback.
  if (typeof window === 'undefined') return () => undefined;

  const initialHashRoute = parseRouteHash(window.location.hash);
  void (initialHashRoute && (
    onRoute(initialHashRoute),
    history.replaceState(null, '', `${location.pathname}${location.search}`)
  ));

  const bridge = widgetBridge();
  void (bridge && bridge.getLaunchRoute().then(result => {
    void (result.route && onRoute(result.route));
  }).catch(() => undefined));

  // eslint-disable-next-line functional/prefer-immutable-types -- Native iOS AppDelegate dispatches a CustomEvent with the tapped widget route.
  const handleCustomRoute = (event: Event) => {
    const detail = (event as CustomEvent<Readonly<{ route?: string }> | string>).detail;
    const route = typeof detail === 'string' ? detail : detail?.route;
    void (route && onRoute(route.trim().toLowerCase()));
  };
  // eslint-disable-next-line functional/functional-parameters -- Respond to hash-based route transitions triggered from links.
  const handleHashChange = () => {
    const next = parseRouteHash(window.location.hash);
    void (next && (onRoute(next), history.replaceState(null, '', `${location.pathname}${location.search}`)));
  };

  window.addEventListener(NATIVE_ROUTE_EVENT, handleCustomRoute);
  window.addEventListener('hashchange', handleHashChange);
  // eslint-disable-next-line functional/functional-parameters -- Remove native route listeners on component teardown.
  return () => {
    window.removeEventListener(NATIVE_ROUTE_EVENT, handleCustomRoute);
    window.removeEventListener('hashchange', handleHashChange);
  };
}
