import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

import {
  type HapticImpactStyle,
  type IHapticsProvider,
} from '../core/contracts';

/** Hooks opcionais de ciclo de vida mobile (background / foreground). */
export interface PlatformHooks {
  onPause?: () => void;
  onResume?: () => void;
}

/** Ponte unificada entre a aplicação web e os recursos nativos Capacitor. */
export interface PlatformBridge {
  readonly isNative: boolean;
  readonly haptics: IHapticsProvider;
  dispose: () => void;
}

const STATUS_BAR_BG_COLOR = '#191438';

const WEB_VIBRATE_PATTERNS: Readonly<Record<HapticImpactStyle, number | number[]>> = {
  light: 10,
  medium: 18,
  heavy: 32,
  selection: 8,
  success: [12, 24, 18],
  warning: [20, 30, 20],
  error: [35, 30, 35],
};

function safeIsNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function hasWebVibrate(): boolean {
  try {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    );
  } catch {
    return false;
  }
}

function swallowPromise(promise: Promise<unknown> | undefined): void {
  if (promise && typeof promise.catch === 'function') {
    promise.catch(() => {
      // Falha silenciosa intencional: plugins nativos são best-effort.
    });
  }
}

/**
 * Implementação de `IHapticsProvider` usando `@capacitor/haptics` no nativo,
 * com fallback leve opcional para `navigator.vibrate` na web e no-op em Node/Vitest.
 */
export class CapacitorHapticsProvider implements IHapticsProvider {
  private enabled: boolean;

  constructor(enabled = true) {
    this.enabled = enabled;
  }

  isSupported(): boolean {
    return safeIsNativePlatform() || hasWebVibrate();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  trigger(style: HapticImpactStyle): void {
    if (!this.enabled) {
      return;
    }

    if (safeIsNativePlatform()) {
      this.triggerNative(style);
      return;
    }

    this.triggerWebFallback(style);
  }

  private triggerNative(style: HapticImpactStyle): void {
    try {
      switch (style) {
        case 'light':
          swallowPromise(Haptics.impact({ style: ImpactStyle.Light }));
          break;
        case 'medium':
          swallowPromise(Haptics.impact({ style: ImpactStyle.Medium }));
          break;
        case 'heavy':
          swallowPromise(Haptics.impact({ style: ImpactStyle.Heavy }));
          break;
        case 'selection':
          swallowPromise(Haptics.selectionChanged());
          break;
        case 'success':
          swallowPromise(
            Haptics.notification({ type: NotificationType.Success }),
          );
          break;
        case 'warning':
          swallowPromise(
            Haptics.notification({ type: NotificationType.Warning }),
          );
          break;
        case 'error':
          swallowPromise(
            Haptics.notification({ type: NotificationType.Error }),
          );
          break;
      }
    } catch {
      // Nunca propagar erro de hardware/plugin para a simulação ou UI.
    }
  }

  private triggerWebFallback(style: HapticImpactStyle): void {
    if (!hasWebVibrate()) {
      return;
    }

    try {
      const userActivation = (
        navigator as Navigator & {
          readonly userActivation?: { readonly hasBeenActive?: boolean };
        }
      ).userActivation;
      if (userActivation && userActivation.hasBeenActive === false) {
        return;
      }
      navigator.vibrate(WEB_VIBRATE_PATTERNS[style]);
    } catch {
      // Alguns navegadores bloqueiam vibrate antes de gesto do usuário.
    }
  }
}

/**
 * Inicializa a camada mobile Capacitor com proteção defensiva total para web/Node:
 * - trava orientação em retrato (`portrait`)
 * - configura `StatusBar` (`Style.Dark`, overlay)
 * - esconde `SplashScreen` de forma segura
 * - registra listener de background/foreground (`onPause` / `onResume`)
 */
export async function initMobilePlatform(
  hooks?: PlatformHooks,
): Promise<PlatformBridge> {
  const isNative = safeIsNativePlatform();
  const haptics = new CapacitorHapticsProvider();
  const nativeHandles: PluginListenerHandle[] = [];
  let webVisibilityCleanup: (() => void) | null = null;
  let disposed = false;

  if (isNative) {
    try {
      await ScreenOrientation.lock({ orientation: 'portrait' });
    } catch {
      // Não suportado ou restringido (ex.: tablet Android 16+ / emulador).
    }

    try {
      await StatusBar.setOverlaysWebView({ overlay: true });
    } catch {
      // Android 15+ ignora overlaysWebView.
    }

    try {
      await StatusBar.setStyle({ style: Style.Dark });
    } catch {
      // Best-effort.
    }

    try {
      await StatusBar.setBackgroundColor({ color: STATUS_BAR_BG_COLOR });
    } catch {
      // Best-effort.
    }

    try {
      await SplashScreen.hide();
    } catch {
      // Pode já ter sido escondida via launchAutoHide.
    }

    try {
      const handle = await App.addListener('appStateChange', (state) => {
        if (disposed) {
          return;
        }
        if (state.isActive) {
          hooks?.onResume?.();
        } else {
          hooks?.onPause?.();
        }
      });

      if (disposed) {
        swallowPromise(handle.remove());
      } else {
        nativeHandles.push(handle);
      }
    } catch {
      // Falha silenciosa se App plugin não estiver disponível.
    }
  } else if (typeof document !== 'undefined' && (hooks?.onPause || hooks?.onResume)) {
    try {
      const handleVisibilityChange = (): void => {
        if (disposed) {
          return;
        }
        if (document.hidden) {
          hooks.onPause?.();
        } else {
          hooks.onResume?.();
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityChange);
      webVisibilityCleanup = (): void => {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      };
    } catch {
      // Ambientes sem suporte a EventTarget em document.
    }
  }

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;

    while (nativeHandles.length > 0) {
      const handle = nativeHandles.pop();
      if (handle) {
        try {
          swallowPromise(handle.remove());
        } catch {
          // Best-effort cleanup.
        }
      }
    }

    if (webVisibilityCleanup) {
      try {
        webVisibilityCleanup();
      } catch {
        // Best-effort cleanup.
      }
      webVisibilityCleanup = null;
    }
  };

  return {
    isNative,
    haptics,
    dispose,
  };
}
