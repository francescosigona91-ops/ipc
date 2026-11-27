import { useCallback, useEffect, useRef, useState } from 'react';
import type { WeekdayKey } from '../types/orders';
import {
  getDateKey,
  getNextOrderNotificationLabel,
  getWeekdayKeyFromDate,
  isClosingInventoryTime,
  shouldTriggerOrderNotification,
} from '../utils/orderLogic';
import { safeGetLocalStorage, safeSetLocalStorage } from '../utils/safeStorage';

const NOTIFIED_OS_DATE_KEY = 'listaordini_notified_os_date_v1';
const DISMISSED_BANNER_DATE_KEY = 'listaordini_dismissed_banner_date_v1';

const WEEKDAY_TO_JS_DAY: Record<WeekdayKey, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

function getMinuteSignature(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}-${d.getMinutes()}`;
}

export function getEffectiveNow(): Date {
  const now = new Date();
  if (typeof window === 'undefined') return now;

  const params = new URLSearchParams(window.location.search);
  const simDay = params.get('simDay') as WeekdayKey | null;
  if (simDay && simDay in WEEKDAY_TO_JS_DAY) {
    const currentDay = now.getDay();
    const targetDay = WEEKDAY_TO_JS_DAY[simDay];
    now.setDate(now.getDate() + (targetDay - currentDay));
  }

  const simHourRaw = params.get('simHour');
  if (simHourRaw !== null) {
    const parsedHour = Number(simHourRaw);
    if (!Number.isNaN(parsedHour) && parsedHour >= 0 && parsedHour <= 23) {
      now.setHours(parsedHour, 0, 0, 0);
    }
  }

  return now;
}

export type NotificationPermState = NotificationPermission | 'unsupported';

function getInitialPermState(): NotificationPermState {
  if (typeof window === 'undefined') return 'unsupported';
  try {
    if (!('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  } catch {
    return 'unsupported';
  }
}

async function dispatchSystemNotification(): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const title = 'ListaOrdini · Promemoria 15:00';
  const options: NotificationOptions = {
    body: 'Sono le 15:00: controlla e prepara gli ordini fornitori di oggi.',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: 'listaordini-daily-1500',
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, options);
        return;
      }
    }
    new Notification(title, options);
  } catch {
    // Ignore browser environments blocking programmatic Notification constructor
  }
}

export function useOrderNotifications() {
  const [effectiveNow, setEffectiveNow] = useState<Date>(getEffectiveNow);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermState>(getInitialPermState);
  const [activeReminder, setActiveReminder] = useState<boolean>(false);
  const lastMinuteSigRef = useRef<string>(getMinuteSignature(effectiveNow));

  const evaluateSchedule = useCallback(() => {
    const now = getEffectiveNow();
    const sig = getMinuteSignature(now);
    if (sig !== lastMinuteSigRef.current) {
      lastMinuteSigRef.current = sig;
      setEffectiveNow(now);
    }

    const todayDateKey = getDateKey(now);
    const lastNotifiedOs = safeGetLocalStorage(NOTIFIED_OS_DATE_KEY);
    const dismissedBannerDate = safeGetLocalStorage(DISMISSED_BANNER_DATE_KEY);

    // Trigger at/after 15:00 every day EXCEPT Saturday (getDay() === 6)
    const shouldFireToday = shouldTriggerOrderNotification(now, null);

    if (shouldFireToday) {
      setActiveReminder(dismissedBannerDate !== todayDateKey);

      if (shouldTriggerOrderNotification(now, lastNotifiedOs)) {
        safeSetLocalStorage(NOTIFIED_OS_DATE_KEY, todayDateKey);
        void dispatchSystemNotification();
      }
    } else {
      setActiveReminder(false);
    }
  }, []);

  useEffect(() => {
    evaluateSchedule();
    const timer = window.setInterval(evaluateSchedule, 30_000);
    return () => window.clearInterval(timer);
  }, [evaluateSchedule]);

  const requestPermission = useCallback(async () => {
    try {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        setNotificationPermission('unsupported');
        return;
      }
      const result = await Notification.requestPermission();
      setNotificationPermission(result);
      if (result === 'granted') {
        const now = getEffectiveNow();
        if (shouldTriggerOrderNotification(now, null)) {
          safeSetLocalStorage(NOTIFIED_OS_DATE_KEY, getDateKey(now));
          void dispatchSystemNotification();
        }
      }
    } catch {
      // Ignore permission rejection errors
    }
  }, []);

  const dismissReminder = useCallback(() => {
    const now = getEffectiveNow();
    safeSetLocalStorage(DISMISSED_BANNER_DATE_KEY, getDateKey(now));
    setActiveReminder(false);
  }, []);

  return {
    effectiveNow,
    systemTodayKey: getWeekdayKeyFromDate(effectiveNow),
    isClosingMode: isClosingInventoryTime(effectiveNow),
    nextNotificationLabel: getNextOrderNotificationLabel(effectiveNow),
    notificationPermission,
    activeReminder,
    requestPermission,
    dismissReminder,
  };
}
