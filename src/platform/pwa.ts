/**
 * PWA 離線就緒偵測、Service Worker 註冊與 iPad Safari 手勢防護
 */

export interface PwaStatusCallbacks {
  readonly onOfflineReady?: () => void;
  readonly onOnlineChange?: (isOnline: boolean) => void;
}

interface SafariNavigator extends Navigator {
  readonly standalone?: boolean;
}

/** 偵測目前是否以主畫面獨立 PWA（Standalone）模式開啟 */
export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const matchStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    typeof navigator !== 'undefined' && (navigator as SafariNavigator).standalone === true;
  return matchStandalone || iosStandalone;
}

/**
 * 初始化 PWA 離線支援與 iPad Safari 雙指縮放防護，回傳清理函式
 * （vite-plugin-pwa 會自動注入 sw.js 註冊，本模組額外監聽 ready 與網路狀態）
 */
export function initPwaSupport(callbacks: PwaStatusCallbacks = {}): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let disposed = false;
  let controllerReloaded = false;
  const hadController =
    'serviceWorker' in navigator && Boolean(navigator.serviceWorker?.controller);

  const handleControllerChange = (): void => {
    // 僅在原本已有舊版 SW 接管且切換到新版 SW 時自動刷新一次（不影響 localStorage 殘局）
    if (disposed || controllerReloaded || !hadController) return;
    controllerReloaded = true;
    window.location.reload();
  };

  // 監聽 Service Worker 預快取就緒（飛航模式可冷啟動）與新版 SW 接管自動更新
  if ('serviceWorker' in navigator && navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    navigator.serviceWorker.ready
      .then(() => {
        if (!disposed) {
          callbacks.onOfflineReady?.();
        }
      })
      .catch(() => {
        // 開發環境或非安全來源靜默忽略
      });
  }

  const handleOnline = (): void => {
    callbacks.onOnlineChange?.(true);
  };
  const handleOffline = (): void => {
    callbacks.onOnlineChange?.(false);
  };

  // 阻止 iPad Safari 捏合縮放破壞單螢幕 4:3 佈局
  const preventGesture = (event: Event): void => {
    event.preventDefault();
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('gesturechange', preventGesture, { passive: false });

  return () => {
    disposed = true;
    if ('serviceWorker' in navigator && navigator.serviceWorker) {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    }
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    document.removeEventListener('gesturestart', preventGesture);
    document.removeEventListener('gesturechange', preventGesture);
  };
}
