import { useCallback, useEffect, useState } from 'react';
import { safeGetLocalStorage, safeSetLocalStorage } from '../utils/safeStorage';

const THEME_STORAGE_KEY = 'ordini_ipc_theme_v1';

function getInitialDark(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = safeGetLocalStorage(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false;
  } catch {
    return false;
  }
}

export function useTheme() {
  const [isDark, setIsDark] = useState<boolean>(getInitialDark);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    safeSetLocalStorage(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  }, [isDark]);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => !prev);
  }, []);

  return { isDark, toggleTheme };
}
