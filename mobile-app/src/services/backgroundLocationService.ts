import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { APP_CONFIG } from '../constants/config';

export const BACKGROUND_LOCATION_TASK = 'EXTRA_DIESEL_BACKGROUND_GPS';
const ACTIVE_ORDERS_KEY = 'ed_bg_active_order_ids';
let bgPromptShownThisSession = false;

/**
 * Requests Android foreground & background location permissions ONLY after the
 * user has accepted the in-app Prominent Disclosure modal.
 */
export async function requestCaptainLocationAfterDisclosure(): Promise<{
  foregroundGranted: boolean;
  backgroundGranted: boolean;
}> {
  if (Platform.OS === 'web') {
    return { foregroundGranted: true, backgroundGranted: false };
  }

  let fg = await Location.getForegroundPermissionsAsync();
  if (fg.status !== 'granted') {
    fg = await Location.requestForegroundPermissionsAsync();
  }
  if (fg.status !== 'granted') {
    return { foregroundGranted: false, backgroundGranted: false };
  }

  let bgGranted = false;
  if ((Location as any).getBackgroundPermissionsAsync && (Location as any).requestBackgroundPermissionsAsync) {
    try {
      const bg = await Location.getBackgroundPermissionsAsync();
      if (bg.status === 'granted') {
        bgGranted = true;
      } else if (!bgPromptShownThisSession) {
        bgPromptShownThisSession = true;
        const reqBg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
        bgGranted = reqBg?.status === 'granted';
      }
    } catch {}
  }

  return { foregroundGranted: true, backgroundGranted: bgGranted };
}

// Top-level background task definition so Android continues transmitting GPS
// even when the Delivery Captain switches to Google Maps or locks the screen.
if (Platform.OS !== 'web') {
  TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
    if (error || !data) return;
    try {
      const { locations } = data as { locations?: Location.LocationObject[] };
      if (!locations || locations.length === 0) return;

      const latest = locations[locations.length - 1];
      const { latitude, longitude, heading, speed } = latest.coords;

      const storedIds = await AsyncStorage.getItem(ACTIVE_ORDERS_KEY);
      if (!storedIds) return;
      const orderIds: string[] = JSON.parse(storedIds);
      if (!Array.isArray(orderIds) || orderIds.length === 0) return;

      const baseUrl = APP_CONFIG.LIVE_API_BASE_URL || 'https://extradiesel.in';
      const speedKmh = speed && speed > 0 ? Math.round(speed * 3.6) : 0;

      await Promise.all(
        orderIds.map((orderId) =>
          fetch(`${baseUrl}/api/orders/${orderId}/location`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              lat: latitude,
              lon: longitude,
              heading: heading ?? 0,
              speed: speedKmh,
            }),
          }).catch(() => {})
        )
      );
    } catch {}
  });
}

export async function startBackgroundLocationTracking(orderIds: string[]): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await AsyncStorage.setItem(ACTIVE_ORDERS_KEY, JSON.stringify(orderIds));
    if (orderIds.length === 0) {
      await stopBackgroundLocationTracking();
      return;
    }

    // Never trigger an OS permission prompt without going through the in-app Prominent Disclosure modal.
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== 'granted') {
      return;
    }

    const alreadyStarted = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    if (!alreadyStarted) {
      await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: 3000,
        distanceInterval: 5,
        deferredUpdatesInterval: 3000,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: 'Extra Diesel • Live Delivery Active',
          notificationBody: 'Sharing live bowser GPS with customer while navigating',
          notificationColor: '#DC2626',
        },
      });
    }
  } catch (err) {
    console.warn('Background GPS start error:', err);
  }
}

export async function stopBackgroundLocationTracking(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await AsyncStorage.removeItem(ACTIVE_ORDERS_KEY);
    const started = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    if (started) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }
  } catch {}
}
