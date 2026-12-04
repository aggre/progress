import 'astro/client';

/* eslint-disable functional/type-declaration-immutability, functional/no-mixed-types, functional/prefer-immutable-types -- Extend native browser types with the single-use installation event, its completion Promise, and shared mutable prompt state. */
declare global {
  interface BrowserInstallPrompt extends Event {
    readonly prompt: () => Promise<void>;
    readonly userChoice: Promise<Readonly<{ outcome: 'accepted' | 'dismissed' }>>;
  }
  interface NativeWidgetBridgePlugin {
    readonly syncSession: (options: Readonly<{ token: string; apiBaseUrl: string }>) => Promise<void>;
    readonly clearSession: () => Promise<void>;
    readonly saveSnapshot: (options: Readonly<{ snapshotJson: string }>) => Promise<void>;
    readonly getLaunchRoute: () => Promise<Readonly<{ route: string | null }>>;
  }
  interface NativeCapacitorBridge {
    readonly isNativePlatform?: () => boolean;
    readonly getPlatform?: () => string;
    readonly Plugins?: Readonly<{ WidgetBridge?: NativeWidgetBridgePlugin }>;
  }
  interface Window {
    readonly littleInstall: { prompt: BrowserInstallPrompt | null; installed: boolean };
    readonly Capacitor?: NativeCapacitorBridge;
  }
  interface Navigator {
    readonly standalone?: boolean;
  }
}
/* eslint-enable functional/type-declaration-immutability, functional/no-mixed-types, functional/prefer-immutable-types */
