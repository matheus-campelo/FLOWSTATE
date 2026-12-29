import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type HapticImpactStyle } from '../core/contracts';

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn(() => false),
  hapticsImpact: vi.fn(async () => undefined),
  hapticsSelectionChanged: vi.fn(async () => undefined),
  hapticsNotification: vi.fn(async () => undefined),
  orientationLock: vi.fn(async () => undefined),
  statusBarSetOverlays: vi.fn(async () => undefined),
  statusBarSetStyle: vi.fn(async () => undefined),
  statusBarSetBackgroundColor: vi.fn(async () => undefined),
  splashHide: vi.fn(async () => undefined),
  appStateListener: null as ((state: { isActive: boolean }) => void) | null,
  handleRemove: vi.fn(async () => undefined),
  appAddListener: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: mocks.isNativePlatform,
  },
}));

vi.mock('@capacitor/haptics', () => ({
  Haptics: {
    impact: mocks.hapticsImpact,
    selectionChanged: mocks.hapticsSelectionChanged,
    notification: mocks.hapticsNotification,
  },
  ImpactStyle: {
    Light: 'LIGHT',
    Medium: 'MEDIUM',
    Heavy: 'HEAVY',
  },
  NotificationType: {
    Success: 'SUCCESS',
    Warning: 'WARNING',
    Error: 'ERROR',
  },
}));

vi.mock('@capacitor/screen-orientation', () => ({
  ScreenOrientation: {
    lock: mocks.orientationLock,
  },
}));

vi.mock('@capacitor/status-bar', () => ({
  StatusBar: {
    setOverlaysWebView: mocks.statusBarSetOverlays,
    setStyle: mocks.statusBarSetStyle,
    setBackgroundColor: mocks.statusBarSetBackgroundColor,
  },
  Style: {
    Dark: 'DARK',
    Light: 'LIGHT',
    Default: 'DEFAULT',
  },
}));

vi.mock('@capacitor/splash-screen', () => ({
  SplashScreen: {
    hide: mocks.splashHide,
  },
}));

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: mocks.appAddListener,
  },
}));

import {
  CapacitorHapticsProvider,
  initMobilePlatform,
  type PlatformBridge,
} from './index';

const ALL_STYLES: readonly HapticImpactStyle[] = [
  'light',
  'medium',
  'heavy',
  'selection',
  'success',
  'warning',
  'error',
];

describe('CapacitorHapticsProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isNativePlatform.mockReturnValue(false);
    mocks.appStateListener = null;
    mocks.appAddListener.mockImplementation(
      async (
        _event: string,
        listener: (state: { isActive: boolean }) => void,
      ) => {
        mocks.appStateListener = listener;
        return { remove: mocks.handleRemove };
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('acts as a safe no-op in non-native Node/Vitest environment without vibrate', () => {
    vi.stubGlobal('navigator', {});
    const haptics = new CapacitorHapticsProvider();

    expect(haptics.isSupported()).toBe(false);
    expect(haptics.isEnabled()).toBe(true);

    for (const style of ALL_STYLES) {
      expect(() => haptics.trigger(style)).not.toThrow();
    }

    expect(mocks.hapticsImpact).not.toHaveBeenCalled();
    expect(mocks.hapticsSelectionChanged).not.toHaveBeenCalled();
    expect(mocks.hapticsNotification).not.toHaveBeenCalled();
  });

  it('respects setEnabled(false), userActivation gate, and optional navigator.vibrate fallback on web', () => {
    const vibrate = vi.fn(() => true);
    vi.stubGlobal('navigator', {
      vibrate,
      userActivation: { hasBeenActive: false },
    });

    const haptics = new CapacitorHapticsProvider();
    expect(haptics.isSupported()).toBe(true);

    // Antes do primeiro gesto do usuário, evita intervention error no Chrome.
    haptics.trigger('light');
    expect(vibrate).not.toHaveBeenCalled();

    vi.stubGlobal('navigator', {
      vibrate,
      userActivation: { hasBeenActive: true },
    });

    haptics.trigger('light');
    expect(vibrate).toHaveBeenCalledWith(10);

    haptics.setEnabled(false);
    expect(haptics.isEnabled()).toBe(false);
    haptics.trigger('heavy');
    expect(vibrate).toHaveBeenCalledTimes(1);

    haptics.setEnabled(true);
    vibrate.mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => haptics.trigger('error')).not.toThrow();
  });

  it('maps every HapticImpactStyle to native @capacitor/haptics when native', () => {
    mocks.isNativePlatform.mockReturnValue(true);
    const haptics = new CapacitorHapticsProvider();

    expect(haptics.isSupported()).toBe(true);

    for (const style of ALL_STYLES) {
      haptics.trigger(style);
    }

    expect(mocks.hapticsImpact).toHaveBeenCalledWith({ style: 'LIGHT' });
    expect(mocks.hapticsImpact).toHaveBeenCalledWith({ style: 'MEDIUM' });
    expect(mocks.hapticsImpact).toHaveBeenCalledWith({ style: 'HEAVY' });
    expect(mocks.hapticsSelectionChanged).toHaveBeenCalledTimes(1);
    expect(mocks.hapticsNotification).toHaveBeenCalledWith({ type: 'SUCCESS' });
    expect(mocks.hapticsNotification).toHaveBeenCalledWith({ type: 'WARNING' });
    expect(mocks.hapticsNotification).toHaveBeenCalledWith({ type: 'ERROR' });
  });
});

describe('initMobilePlatform', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isNativePlatform.mockReturnValue(false);
    mocks.appStateListener = null;
    mocks.appAddListener.mockImplementation(
      async (
        _event: string,
        listener: (state: { isActive: boolean }) => void,
      ) => {
        mocks.appStateListener = listener;
        return { remove: mocks.handleRemove };
      },
    );
  });

  it('returns safe non-native bridge and idempotent dispose() on web/node', async () => {
    const onPause = vi.fn();
    const onResume = vi.fn();

    const bridge: PlatformBridge = await initMobilePlatform({
      onPause,
      onResume,
    });

    expect(bridge.isNative).toBe(false);
    expect(bridge.haptics.isEnabled()).toBe(true);
    expect(mocks.orientationLock).not.toHaveBeenCalled();
    expect(mocks.statusBarSetStyle).not.toHaveBeenCalled();
    expect(mocks.splashHide).not.toHaveBeenCalled();
    expect(mocks.appAddListener).not.toHaveBeenCalled();

    expect(() => bridge.dispose()).not.toThrow();
    expect(() => bridge.dispose()).not.toThrow();
  });

  it('locks portrait, configures status bar, hides splash, wires appStateChange and cleans up on dispose()', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    const onPause = vi.fn();
    const onResume = vi.fn();

    const bridge = await initMobilePlatform({ onPause, onResume });

    expect(bridge.isNative).toBe(true);
    expect(mocks.orientationLock).toHaveBeenCalledWith({
      orientation: 'portrait',
    });
    expect(mocks.statusBarSetOverlays).toHaveBeenCalledWith({ overlay: true });
    expect(mocks.statusBarSetStyle).toHaveBeenCalledWith({ style: 'DARK' });
    expect(mocks.statusBarSetBackgroundColor).toHaveBeenCalledWith({
      color: '#191438',
    });
    expect(mocks.splashHide).toHaveBeenCalledTimes(1);
    expect(mocks.appAddListener).toHaveBeenCalledTimes(1);

    mocks.appStateListener?.({ isActive: false });
    expect(onPause).toHaveBeenCalledTimes(1);

    mocks.appStateListener?.({ isActive: true });
    expect(onResume).toHaveBeenCalledTimes(1);

    bridge.dispose();
    bridge.dispose();
    expect(mocks.handleRemove).toHaveBeenCalledTimes(1);

    // Após dispose, callbacks pendentes não devem disparar.
    mocks.appStateListener?.({ isActive: false });
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it('swallows native plugin rejections defensively without breaking startup', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.orientationLock.mockRejectedValueOnce(new Error('not supported'));
    mocks.statusBarSetOverlays.mockRejectedValueOnce(new Error('android 15'));
    mocks.statusBarSetStyle.mockRejectedValueOnce(new Error('failed'));
    mocks.statusBarSetBackgroundColor.mockRejectedValueOnce(new Error('failed'));
    mocks.splashHide.mockRejectedValueOnce(new Error('already hidden'));
    mocks.appAddListener.mockRejectedValueOnce(new Error('unavailable'));

    const bridge = await initMobilePlatform({
      onPause: () => undefined,
      onResume: () => undefined,
    });

    expect(bridge.isNative).toBe(true);
    expect(() => bridge.dispose()).not.toThrow();
  });
});
