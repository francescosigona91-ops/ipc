import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import {
  APP_VERSION,
  hasAppChanged,
  LATEST_RELEASE_NOTES,
  type AppVersionInfo,
} from '../utils/appVersion';

const VERSION_POLL_INTERVAL_MS = 15 * 60 * 1000;
const SW_UPDATE_INTERVAL_MS = 20 * 60 * 1000;
const VERSION_FETCH_TIMEOUT_MS = 3_500;
const VISIBILITY_FETCH_THROTTLE_MS = 2 * 60 * 1000;

export function useAppUpdate() {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const initialBuildIdRef = useRef<string | null>(null);
  const lastVersionFetchAtRef = useRef<number>(0);

  const [serverBuildChanged, setServerBuildChanged] = useState(false);
  const [serverVersionMismatch, setServerVersionMismatch] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState('');
  const [releaseInfo, setReleaseInfo] = useState<AppVersionInfo>({
    ...LATEST_RELEASE_NOTES,
    buildId: APP_VERSION,
  });

  const {
    needRefresh: [swNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      registrationRef.current = registration;
    },
    onRegisterError() {
      // Ignore SW registration error in restricted WebKit contexts
    },
  });

  const fetchVersionSnapshot = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return false;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller && typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), VERSION_FETCH_TIMEOUT_MS)
        : null;

    try {
      lastVersionFetchAtRef.current = Date.now();
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        cache: 'no-store',
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as Partial<AppVersionInfo>;
      if (!data || typeof data.buildId !== 'string') return false;

      const nextInfo: AppVersionInfo = {
        version: typeof data.version === 'string' && data.version.trim() ? data.version.trim() : APP_VERSION,
        buildId: data.buildId,
        title: typeof data.title === 'string' ? data.title : LATEST_RELEASE_NOTES.title,
        highlights: Array.isArray(data.highlights)
          ? data.highlights.filter((h): h is string => typeof h === 'string')
          : LATEST_RELEASE_NOTES.highlights,
      };
      setReleaseInfo(nextInfo);

      const versionChangedOnColdStart =
        Boolean(nextInfo.version) && nextInfo.version !== APP_VERSION;
      if (versionChangedOnColdStart) {
        setServerVersionMismatch(true);
      }

      if (initialBuildIdRef.current === null) {
        initialBuildIdRef.current = nextInfo.buildId;
        return versionChangedOnColdStart;
      }

      if (initialBuildIdRef.current !== nextInfo.buildId) {
        setServerBuildChanged(true);
        return true;
      }
      return versionChangedOnColdStart;
    } catch {
      return false;
    } finally {
      if (timeoutId !== null && typeof window !== 'undefined') {
        window.clearTimeout(timeoutId);
      }
    }
  }, []);

  const checkForUpdates = useCallback(
    async (isManual = true): Promise<boolean> => {
      if (isManual) {
        setIsChecking(true);
        setCheckMessage('');
      }
      try {
        if (registrationRef.current) {
          await registrationRef.current.update().catch(() => {});
        }
        const changed = await fetchVersionSnapshot();
        const found = changed || swNeedRefresh || serverVersionMismatch || serverBuildChanged;
        if (isManual) {
          if (found) {
            setCheckMessage('Nuovo aggiornamento obbligatorio pronto da scaricare.');
          } else {
            setCheckMessage(`App già aggiornata alla versione v${releaseInfo.version}.`);
          }
        }
        return found;
      } finally {
        if (isManual) {
          setIsChecking(false);
        }
      }
    },
    [fetchVersionSnapshot, swNeedRefresh, serverVersionMismatch, serverBuildChanged, releaseInfo.version]
  );

  // Initial check + periodic polling + foreground resume checks
  useEffect(() => {
    if (
      import.meta.env.DEV &&
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      navigator.serviceWorker.getRegistrations
    ) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) =>
          Promise.all(
            regs
              .filter((r) => r.active?.scriptURL?.includes('dev-sw.js') || r.installing?.scriptURL?.includes('dev-sw.js'))
              .map((r) => r.unregister())
          )
        )
        .catch(() => {});
    }

    void fetchVersionSnapshot();

    const versionTimer = window.setInterval(() => {
      void fetchVersionSnapshot();
    }, VERSION_POLL_INTERVAL_MS);

    const swTimer = window.setInterval(() => {
      if (registrationRef.current) {
        void registrationRef.current.update().catch(() => {});
      }
    }, SW_UPDATE_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const now = Date.now();
        if (now - lastVersionFetchAtRef.current >= VISIBILITY_FETCH_THROTTLE_MS) {
          void fetchVersionSnapshot();
        }
      }
    };

    const handleOnline = () => {
      void fetchVersionSnapshot();
      if (registrationRef.current) {
        void registrationRef.current.update().catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    return () => {
      window.clearInterval(versionTimer);
      window.clearInterval(swTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [fetchVersionSnapshot]);

  const hasChange =
    hasAppChanged(
      initialBuildIdRef.current,
      releaseInfo.buildId,
      swNeedRefresh,
      APP_VERSION,
      releaseInfo.version
    ) ||
    serverBuildChanged ||
    serverVersionMismatch;

  const applyUpdate = useCallback(async () => {
    setIsUpdating(true);
    try {
      if (registrationRef.current) {
        await registrationRef.current.update().catch(() => {});
      }
      if (swNeedRefresh) {
        await updateServiceWorker(true).catch(() => {});
      }
      if (
        typeof navigator !== 'undefined' &&
        'serviceWorker' in navigator &&
        navigator.serviceWorker.getRegistrations
      ) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
        } catch {
          // Ignore SW unregister restrictions
        }
      }
      if (typeof caches !== 'undefined') {
        try {
          const names = await caches.keys();
          await Promise.all(names.map((name) => caches.delete(name)));
        } catch {
          // Ignore CacheStorage restrictions
        }
      }
      window.location.reload();
    } catch {
      window.location.reload();
    }
  }, [swNeedRefresh, updateServiceWorker]);

  return {
    updateAvailable: hasChange,
    hasPendingChange: hasChange,
    isUpdating,
    isChecking,
    checkMessage,
    currentVersion: APP_VERSION,
    releaseInfo,
    applyUpdate,
    checkForUpdates,
  };
}
