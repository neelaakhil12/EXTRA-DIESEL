import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Modal,
  Alert,
  BackHandler,
  Platform,
  StatusBar,
  ScrollView,
  AppState,
} from 'react-native';
import * as Updates from 'expo-updates';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from './src/constants/theme';
import { ScreenName } from './src/types';
import { DeviceFrame } from './src/components/DeviceFrame';
import { Header } from './src/components/Header';
import { BottomNav } from './src/components/BottomNav';
import { SplashScreen } from './src/screens/SplashScreen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HomeScreen } from './src/screens/HomeScreen';
import { OrderDieselScreen } from './src/screens/OrderDieselScreen';
import { TrackOrderScreen } from './src/screens/TrackOrderScreen';
import { MyOrdersScreen } from './src/screens/MyOrdersScreen';
import { SubscriptionScreen } from './src/screens/SubscriptionScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { AdminScreen } from './src/screens/AdminScreen';
import { DeliveryDashboardScreen } from './src/screens/DeliveryDashboardScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { LocationModal, SavedLocation } from './src/components/LocationModal';
import { initNotifications, sendSystemNotification } from './src/services/notificationService';
import './src/services/backgroundLocationService';
import { APP_CONFIG } from './src/constants/config';
import { io } from 'socket.io-client';

export default function App() {
  return (
    <SafeAreaProvider>
      <MainApp />
    </SafeAreaProvider>
  );
}

function MainApp() {
  // Determine initial screen based on Web URL path (e.g. /admin -> 'admin', /delivery -> 'delivery')
  const getInitialScreen = (): ScreenName => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const path = (window.location.pathname || '').toLowerCase().replace(/\/+$/, '');
      if (path === '/admin' || path.startsWith('/admin')) {
        return 'admin';
      }
      if (path === '/delivery' || path.startsWith('/delivery')) {
        return 'delivery';
      }
      if (path === '/orders' || path.startsWith('/orders')) {
        return 'orders';
      }
      if (path === '/order' || path.startsWith('/order')) {
        return 'order';
      }
      if (path === '/track' || path.startsWith('/track')) {
        return 'track';
      }
      if (path === '/profile' || path.startsWith('/profile')) {
        return 'profile';
      }
      if (path === '/login' || path.startsWith('/login')) {
        return 'login';
      }
      return 'home';
    }
    return 'splash';
  };

  // Navigation stack: Web supports direct URL routes like domain/admin, mobile starts at splash
  const [screenStack, setScreenStack] = useState<ScreenName[]>([getInitialScreen()]);
  const currentScreen = screenStack[screenStack.length - 1];

  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [sessionChecked, setSessionChecked] = useState<boolean>(false);
  const [activeTrackingOrderId, setActiveTrackingOrderId] = useState<string>('ED20261116-8941');
  const [liveFuelRate, setLiveFuelRate] = useState<number | null>(null);
  const [deliveryInitialTab, setDeliveryInitialTab] = useState<'assigned' | 'completed' | 'profile' | 'notifications'>('assigned');

  const SAVED_LOCATION_KEY = 'ed_saved_delivery_location';
  const isPinnedLocationValid = (loc?: SavedLocation | null): boolean => {
    if (!loc || !loc.fullAddress) return false;
    return loc.fullAddress.trim() !== '' && loc.fullAddress !== 'Tap to Pin Delivery Location';
  };

  const readSavedDeliveryLocation = async (): Promise<SavedLocation | null> => {
    try {
      let raw = await AsyncStorage.getItem(SAVED_LOCATION_KEY);
      if (!raw && Platform.OS === 'web' && typeof window !== 'undefined') {
        raw = localStorage.getItem(SAVED_LOCATION_KEY);
      }
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SavedLocation;
      return isPinnedLocationValid(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };

  const persistDeliveryLocation = async (loc: SavedLocation) => {
    try {
      const json = JSON.stringify(loc);
      await AsyncStorage.setItem(SAVED_LOCATION_KEY, json);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        localStorage.setItem(SAVED_LOCATION_KEY, json);
      }
    } catch {}
  };

  // Delivery Location State (Loaded from storage; auto-prompts ONLY if user has never pinned a location)
  const [deliveryLocation, setDeliveryLocation] = useState<SavedLocation>({
    siteName: 'Current Delivery Site',
    plotNo: '',
    street: '',
    landmark: '',
    area: '',
    city: 'Hyderabad',
    pincode: '',
    fullAddress: 'Tap to Pin Delivery Location',
    shortAddress: 'Pin Delivery Site',
  });
  const [showLocationModal, setShowLocationModal] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<{
    name: string;
    email: string;
    phone: string;
    role?: string;
    vehicleNumber?: string;
    profileImage?: string;
  }>({
    name: '',
    email: '',
    phone: '',
    role: 'customer',
    profileImage: undefined,
  });

  // Helper to read lightweight session safely (with backup fallback so app never auto-logouts)
  const readStoredSession = async (): Promise<any | null> => {
    try {
      let stored: string | null = null;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        stored = localStorage.getItem('ed_user_session') || localStorage.getItem('ed_user_session_backup');
      }
      if (!stored) {
        stored = await AsyncStorage.getItem('ed_user_session');
      }
      if (!stored) {
        stored = await AsyncStorage.getItem('ed_user_session_backup');
      }
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.email) return parsed;
      }
      const fallbackEmail = await AsyncStorage.getItem('ed_user_email');
      if (fallbackEmail) {
        const fallbackRole = (await AsyncStorage.getItem('ed_user_role')) || 'customer';
        const fallbackName = (await AsyncStorage.getItem('ed_user_name')) || fallbackEmail.split('@')[0];
        const fallbackPhone = (await AsyncStorage.getItem('ed_user_phone')) || '';
        return { email: fallbackEmail, role: fallbackRole, name: fallbackName, phone: fallbackPhone };
      }
    } catch (e) {}
    return null;
  };

  const persistLightweightSession = async (userData: any) => {
    if (!userData || !userData.email) return;
    // Never store >2MB base64 profileImage inside AsyncStorage session (prevents Android SQLite CursorWindow overflow!)
    const lightSession = {
      name: userData.name || '',
      email: userData.email,
      phone: userData.phone || '',
      role: userData.role || 'customer',
      vehicleNumber: userData.vehicleNumber || undefined,
      profileImage:
        userData.profileImage && !String(userData.profileImage).startsWith('data:')
          ? userData.profileImage
          : undefined,
    };
    const json = JSON.stringify(lightSession);
    try {
      await AsyncStorage.setItem('ed_user_session', json);
      await AsyncStorage.setItem('ed_user_session_backup', json);
      await AsyncStorage.setItem('ed_user_email', lightSession.email);
      await AsyncStorage.setItem('ed_user_role', lightSession.role);
      if (lightSession.name) await AsyncStorage.setItem('ed_user_name', lightSession.name);
      if (lightSession.phone) await AsyncStorage.setItem('ed_user_phone', lightSession.phone);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        localStorage.setItem('ed_user_session', json);
        localStorage.setItem('ed_user_session_backup', json);
      }
    } catch (e) {}
  };

  // Automatically fetch & apply Expo OTA updates without requiring manual app close/reopen
  useEffect(() => {
    if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
    let isChecking = false;
    let lastCheckedAt = 0;

    const checkAndApplyOta = async () => {
      const now = Date.now();
      if (isChecking || now - lastCheckedAt < 60000) return;
      isChecking = true;
      lastCheckedAt = now;
      try {
        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          const fetched = await Updates.fetchUpdateAsync();
          if (fetched.isNew) {
            await Updates.reloadAsync();
          }
        }
      } catch {
        // Ignore offline / transient OTA check errors so startup is never blocked
      } finally {
        isChecking = false;
      }
    };

    checkAndApplyOta();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkAndApplyOta();
      }
    });
    return () => sub.remove();
  }, []);

  // Restore persistent login session and saved delivery site from AsyncStorage / localStorage
  useEffect(() => {
    const restoreSession = async () => {
      try {
        const savedLoc = await readSavedDeliveryLocation();
        if (savedLoc) {
          setDeliveryLocation(savedLoc);
        }

        const user = await readStoredSession();
        if (user && user.email) {
          let phone = user.phone || '';
          if (!phone) {
            const savedPhone = await AsyncStorage.getItem('ed_user_phone');
            if (savedPhone) phone = savedPhone;
          }
          setCurrentUser((prev) => ({ ...prev, ...user, phone: phone || prev.phone }));
          setIsLoggedIn(true);
        }
      } catch (err) {
        console.warn('Session restore error:', err);
      } finally {
        setSessionChecked(true);
      }
    };

    restoreSession();
  }, []);

  // Fetch live fuel rate for header (with AsyncStorage cache to prevent 94.50 flash)
  useEffect(() => {
    AsyncStorage.getItem('ed_cached_rate')
      .then((cached) => {
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (parsed?.rate && !isNaN(Number(parsed.rate))) {
              setLiveFuelRate(Number(parsed.rate));
            }
          } catch {}
        }
      })
      .catch(() => {});

    const fetchRate = async () => {
      try {
        const baseUrl = APP_CONFIG.LIVE_API_BASE_URL || 'https://extradiesel.in';
        const res = await fetch(`${baseUrl}/api/fuel-rate`);
        const data = await res.json();
        if (data.rate && !isNaN(Number(data.rate))) {
          const r = Number(data.rate);
          setLiveFuelRate(r);
          AsyncStorage.setItem('ed_cached_rate', JSON.stringify({ rate: r, city: 'Hyderabad' })).catch(() => {});
        }
      } catch (e) {}
    };
    fetchRate();
  }, []);

  // Sync fresh profile from database whenever user email or login status changes
  useEffect(() => {
    const syncProfile = async () => {
      try {
        if (!currentUser.email) return;
        const baseUrl = APP_CONFIG.LIVE_API_BASE_URL || 'https://extradiesel.in';
        const res = await fetch(`${baseUrl}/api/user/profile?email=${encodeURIComponent(currentUser.email)}`);
        const data = await res.json();
        if (data.success && data.user) {
          setCurrentUser((prev) => ({
            ...prev,
            name: data.user.name || prev.name,
            phone: data.user.phone || prev.phone,
            role: data.user.role || prev.role,
            vehicleNumber: data.user.vehicleNumber || prev.vehicleNumber,
            profileImage: data.user.profileImage || prev.profileImage,
          }));
        }
      } catch (e) {}
    };

    syncProfile();
  }, [currentUser.email, isLoggedIn]);

  const handleUpdateUser = (updatedData: { name?: string; phone?: string; profileImage?: string }) => {
    setCurrentUser((prev) => {
      const updated = {
        ...prev,
        ...updatedData,
      };
      if (updated.email) {
        persistLightweightSession(updated);
      }
      return updated;
    });
  };

  // Navigate forward with history tracking
  const navigateTo = (screen: ScreenName) => {
    setScreenStack((prev) => {
      // Do not duplicate the current screen on top of the stack
      if (prev[prev.length - 1] === screen) {
        return prev;
      }
      // When entering home from splash or login, reset stack to ['home']
      if (screen === 'home' && (prev.includes('splash') || prev.includes('login'))) {
        return ['home'];
      }
      return [...prev, screen];
    });
  };

  // Navigate back one step in history stack
  const goBack = (): boolean => {
    if (screenStack.length > 1) {
      setScreenStack((prev) => {
        if (prev.length > 1) {
          return prev.slice(0, -1);
        }
        return prev;
      });
      return true;
    }
    return false;
  };

  // Android Hardware Back Button & Gesture Navigation Handler
  useEffect(() => {
    const handleBackPress = () => {
      if (screenStack.length > 1) {
        // If at root 'home' screen, don't trap; let system handle exit
        if (currentScreen === 'home') {
          return false;
        }
        goBack();
        return true; // handled
      }
      return false; // let Android default exit behavior happen
    };

    const backSubscription = BackHandler.addEventListener(
      'hardwareBackPress',
      handleBackPress
    );

    return () => backSubscription.remove();
  }, [screenStack, currentScreen]);

  // Web Browser URL synchronization (Keeps address bar in sync: /admin, /orders, /delivery, etc.)
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const targetPath = currentScreen === 'home' ? '/' : `/${currentScreen}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
      }
    }
  }, [currentScreen]);

  // Web Browser Back & Forward URL Navigation
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const handlePopState = () => {
        const path = (window.location.pathname || '').toLowerCase().replace(/\/+$/, '');
        let targetScreen: ScreenName = 'home';
        if (path === '/admin' || path.startsWith('/admin')) targetScreen = 'admin';
        else if (path === '/delivery' || path.startsWith('/delivery')) targetScreen = 'delivery';
        else if (path === '/orders' || path.startsWith('/orders')) targetScreen = 'orders';
        else if (path === '/order' || path.startsWith('/order')) targetScreen = 'order';
        else if (path === '/track' || path.startsWith('/track')) targetScreen = 'track';
        else if (path === '/profile' || path.startsWith('/profile')) targetScreen = 'profile';
        else if (path === '/login' || path.startsWith('/login')) targetScreen = 'login';

        setScreenStack((prev) => {
          if (prev[prev.length - 1] === targetScreen) return prev;
          return [...prev, targetScreen];
        });
      };
      window.addEventListener('popstate', handlePopState);
      return () => window.removeEventListener('popstate', handlePopState);
    }
  }, []);

  // Handle splash completion with guaranteed session restore (prevents auto-logout on restart/reopen)
  const handleSplashFinish = async () => {
    try {
      const user = await readStoredSession();
      if (user && user.email) {
        let phone = user.phone || '';
        if (!phone) {
          const savedPhone = await AsyncStorage.getItem('ed_user_phone');
          if (savedPhone) phone = savedPhone;
        }
        setCurrentUser((prev) => ({ ...prev, ...user, phone: phone || prev.phone }));
        setIsLoggedIn(true);

        // If logged in as delivery partner, ALWAYS keep them on captain dashboard (never customer screen or location modal)
        if (user.role === 'delivery') {
          setShowLocationModal(false);
          setScreenStack(['delivery']);
          return;
        }

        if (
          Platform.OS === 'web' &&
          typeof window !== 'undefined' &&
          (window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin')) &&
          user.role === 'admin'
        ) {
          setScreenStack(['admin']);
          return;
        }

        // Customer role -> Home screen; prompt delivery location ONLY if not saved yet
        const savedLoc = await readSavedDeliveryLocation();
        if (savedLoc) {
          setDeliveryLocation(savedLoc);
          setScreenStack(['home']);
        } else {
          setScreenStack(['home']);
          setTimeout(() => setShowLocationModal(true), 600);
        }
        return;
      }
    } catch (e) {
      console.warn('Splash session check error:', e);
    }

    if (isLoggedIn && currentUser.email) {
      setScreenStack(['home']);
      if (!isPinnedLocationValid(deliveryLocation)) {
        const savedLoc = await readSavedDeliveryLocation();
        if (savedLoc) {
          setDeliveryLocation(savedLoc);
        } else {
          setTimeout(() => setShowLocationModal(true), 600);
        }
      }
    } else {
      setScreenStack(['welcome']);
    }
  };

  // Handle successful login / signup (Routes Customer to Home, Delivery Boy to Fleet, and only Web /admin to Admin)
  const handleLoginSuccess = async (userData: {
    name: string;
    email: string;
    phone: string;
    role?: string;
    vehicleNumber?: string;
    profileImage?: string;
  }) => {
    setCurrentUser((prev) => ({ ...prev, ...userData }));
    setIsLoggedIn(true);
    await persistLightweightSession(userData);

    if (userData.role === 'delivery') {
      setShowLocationModal(false);
      setScreenStack(['delivery']);
    } else if (
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      (window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin')) &&
      userData.role === 'admin'
    ) {
      setScreenStack(['admin']);
    } else {
      // In Mobile App and Main Website: Always route users to Customer Home Screen
      setScreenStack(['home']);
      // Prompt for delivery location ONLY if no pinned location is saved yet
      const savedLoc = isPinnedLocationValid(deliveryLocation)
        ? deliveryLocation
        : await readSavedDeliveryLocation();
      if (savedLoc) {
        setDeliveryLocation(savedLoc);
      } else {
        setTimeout(() => setShowLocationModal(true), 600);
      }
    }
  };

  // Handle guest mode / skip login
  const handleSkipLogin = async () => {
    setScreenStack(['home']);
    const savedLoc = isPinnedLocationValid(deliveryLocation)
      ? deliveryLocation
      : await readSavedDeliveryLocation();
    if (savedLoc) {
      setDeliveryLocation(savedLoc);
    } else {
      setTimeout(() => setShowLocationModal(true), 600);
    }
  };

  // Handle order placed
  const handleOrderSuccess = (orderId: string) => {
    setActiveTrackingOrderId(orderId);
    navigateTo('track');
  };

  // Handle logout (supports both Web window.confirm and Native Alert.alert)
  const performLogout = async () => {
    try {
      await AsyncStorage.multiRemove([
        'ed_user_session',
        'ed_user_session_backup',
        'ed_user_email',
        'ed_user_role',
        'ed_user_name',
        'ed_user_phone',
      ]);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        localStorage.removeItem('ed_user_session');
        localStorage.removeItem('ed_user_session_backup');
        localStorage.removeItem('ed_user_email');
        localStorage.removeItem('ed_user_role');
        localStorage.removeItem('ed_user_name');
        localStorage.removeItem('ed_user_phone');
      }
      if (Platform.OS !== 'web') {
        const { GoogleSignin } = require('@react-native-google-signin/google-signin');
        await GoogleSignin.signOut();
      }
    } catch (e) {}
    setCurrentUser({
      name: '',
      email: '',
      phone: '',
      role: 'customer',
      profileImage: undefined,
    });
    setIsLoggedIn(false);
    setScreenStack(['welcome']);
  };

  const handleLogout = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm('Are you sure you want to log out?')) {
        performLogout();
      }
      return;
    }

    Alert.alert('Confirm Logout', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: performLogout,
      },
    ]);
  };

  const getHeaderTitle = (): string | undefined => {
    switch (currentScreen) {
      case 'order':
        return 'Order Diesel';
      case 'track':
        return 'Live Bowser Track';
      case 'orders':
        return 'My Orders';
      case 'invoices':
        return 'Tax Invoices';
      case 'notifications':
        return 'Notifications';
      case 'subscription':
        return 'Subscriptions';
      case 'profile':
        return 'My Account';
      case 'admin':
        return 'Admin Control Center';
      case 'delivery':
        return 'Bowser Delivery Portal';
      default:
        return undefined; // shows brand home bar
    }
  };

  const showHeader = currentScreen !== 'splash' && currentScreen !== 'welcome' && currentScreen !== 'login' && currentScreen !== 'admin' && currentScreen !== 'delivery';
  const showBottomNav = currentScreen !== 'splash' && currentScreen !== 'welcome' && currentScreen !== 'login' && currentScreen !== 'admin' && currentScreen !== 'delivery';
  // No back arrow buttons in header; app relies on Android nav buttons & system swipe gestures
  const showBackBtn = false;

  // Initialize System Status Bar Push Notifications
  useEffect(() => {
    let cleanupFn: (() => void) | undefined;
    const init = async () => {
      cleanupFn = await initNotifications((data?: any) => {
        // Tapping status bar notification navigates to Captain Dashboard notifications if from driver, else Notifications Screen
        if (
          data?.screen === 'delivery' ||
          data?.screen === 'delivery_dashboard' ||
          data?.targetTab === 'notifications' ||
          data?.type === 'driver'
        ) {
          setDeliveryInitialTab('notifications');
          navigateTo('delivery');
        } else {
          navigateTo('notifications');
        }
      });
    };
    init();
    return () => {
      cleanupFn?.();
    };
  }, []);

  // Real-time & Offline Sync: Notify ONLY the matching user on ALL order lifecycle events
  useEffect(() => {
    const userEmail = currentUser?.email?.toLowerCase().trim();
    if (!userEmail) return;

    const baseUrl = APP_CONFIG.LIVE_API_BASE_URL || 'https://extradiesel.in';

    const triggerUserNotifOnce = async (notif: {
      id?: string;
      title: string;
      body: string;
      type?: 'order' | 'driver' | 'subscription' | 'rate';
    }) => {
      try {
        await sendSystemNotification(
          notif.title,
          notif.body,
          notif.type || 'order',
          false,
          userEmail
        );
      } catch {}
    };

    // Sync any missed server notifications for THIS user only
    fetch(`${baseUrl}/api/user/notifications?email=${encodeURIComponent(userEmail)}`)
      .then((r) => r.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.notifications)) {
          data.notifications.slice(0, 15).forEach((n: any) => {
            triggerUserNotifOnce({
              id: n.id,
              title: n.title,
              body: n.body,
              type: n.type || 'order',
            });
          });
        }
      })
      .catch(() => {});

    const socket = io(baseUrl, { transports: ['websocket', 'polling'] });
    socket.on('user_notification', (payload: any) => {
      const targetEmail = (payload?.email || '').toLowerCase().trim();
      const notif = payload?.notification;
      if (targetEmail && targetEmail === userEmail && notif?.title && notif?.body) {
        triggerUserNotifOnce(notif);
        if (notif.title === 'Order Cancelled') {
          Alert.alert(notif.title, notif.body);
        }
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [currentUser?.email]);

  const insets = useSafeAreaInsets();
  const topInset = Platform.OS === 'android'
    ? Math.max(insets.top, StatusBar.currentHeight || 28)
    : insets.top;

  useEffect(() => {
    if (Platform.OS === 'android') {
      (StatusBar as any).setBackgroundColor?.('#FFFFFF');
      (StatusBar as any).setBarStyle?.('dark-content');
      (StatusBar as any).setTranslucent?.(false);
    }
  }, []);

  return (
    <DeviceFrame>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" />

        {/* Top Status Bar Spacer - Keeps status bar in standard phone color (#FFFFFF) and prevents red bleed */}
        {(showHeader || currentScreen === 'delivery' || currentScreen === 'admin') && topInset > 0 && (
          <View style={{ height: topInset, backgroundColor: '#FFFFFF', width: '100%' }} />
        )}

        {/* Header */}
        {showHeader && (
          <Header
            title={getHeaderTitle()}
            userName={currentUser.name}
            userAvatar={currentUser.profileImage}
            userRole={currentUser.role}
            liveFuelRate={liveFuelRate}
            showBack={showBackBtn}
            onBack={goBack}
            onNotificationPress={() => navigateTo('notifications')}
            onProfilePress={() => navigateTo('profile')}
            currentScreen={currentScreen}
            onNavigate={(screen) => navigateTo(screen)}
            isLoggedIn={isLoggedIn}
            onLoginPress={() => navigateTo('login')}
            onLogout={handleLogout}
            currentLocationText={deliveryLocation.shortAddress || deliveryLocation.fullAddress}
            onLocationPress={() => setShowLocationModal(true)}
          />
        )}

        {/* Main Screen Content */}
        <View style={styles.screenContent}>
          {currentScreen === 'splash' && (
            <SplashScreen onFinish={handleSplashFinish} />
          )}

          {currentScreen === 'welcome' && (
            <WelcomeScreen
              onLoginPress={() => navigateTo('login')}
            />
          )}

          {currentScreen === 'login' && (
            <LoginScreen
              onLoginSuccess={handleLoginSuccess}
            />
          )}

          {currentScreen === 'home' && (
            <HomeScreen
              onNavigate={(screen) => navigateTo(screen)}
              userEmail={currentUser.email}
            />
          )}

          {currentScreen === 'order' && (
            <OrderDieselScreen
              onOrderSuccess={handleOrderSuccess}
              onNavigate={(screen) => navigateTo(screen)}
              currentUser={currentUser}
              deliveryLocation={deliveryLocation}
              onOpenLocationModal={() => setShowLocationModal(true)}
            />
          )}

          {currentScreen === 'track' && (
            <TrackOrderScreen
              orderId={activeTrackingOrderId}
              onNavigate={(screen) => navigateTo(screen)}
              currentUser={currentUser}
            />
          )}

          {currentScreen === 'orders' && (
            <MyOrdersScreen
              mode="orders"
              currentUser={currentUser}
              onNavigate={(screen) => navigateTo(screen)}
              onSelectOrder={(id) => {
                setActiveTrackingOrderId(id);
                navigateTo('track');
              }}
            />
          )}

          {currentScreen === 'invoices' && (
            <MyOrdersScreen
              mode="invoices"
              currentUser={currentUser}
              onNavigate={(screen) => navigateTo(screen)}
              onSelectOrder={(id) => {
                setActiveTrackingOrderId(id);
                navigateTo('track');
              }}
            />
          )}

          {currentScreen === 'notifications' && (
            <NotificationsScreen
              userEmail={currentUser.email}
              onNavigate={(screen) => navigateTo(screen)}
              onSelectOrder={(id) => {
                setActiveTrackingOrderId(id);
                navigateTo('track');
              }}
            />
          )}

          {currentScreen === 'subscription' && (
            <SubscriptionScreen
              onNavigate={(screen) => navigateTo(screen)}
              userEmail={currentUser.email}
              deliveryLocation={deliveryLocation}
              onOpenLocationModal={() => setShowLocationModal(true)}
              onSelectOrder={(id) => {
                setActiveTrackingOrderId(id);
                navigateTo('track');
              }}
            />
          )}

          {currentScreen === 'profile' && (
            <ProfileScreen
              user={currentUser}
              onLogout={handleLogout}
              onNavigate={(screen) => navigateTo(screen)}
              onUpdateUser={handleUpdateUser}
            />
          )}

          {currentScreen === 'admin' && Platform.OS === 'web' && (
            <AdminScreen
              onNavigate={(screen) => navigateTo(screen)}
              currentUser={currentUser}
            />
          )}

          {currentScreen === 'delivery' && (
            <DeliveryDashboardScreen
              onNavigate={(screen) => navigateTo(screen)}
              onLogout={handleLogout}
              currentUser={currentUser}
              initialTab={deliveryInitialTab}
              onUpdateUser={handleUpdateUser}
            />
          )}
        </View>

        {/* Bottom Navigation */}
        {showBottomNav && (
          <BottomNav
            currentScreen={currentScreen}
            onNavigate={(screen) => navigateTo(screen)}
          />
        )}
        {/* Global Delivery Location Pin Modal (Prompts ONLY on Customer Home screen after login, NEVER for delivery partner) */}
        <LocationModal
          visible={showLocationModal && currentScreen === 'home' && currentUser?.role !== 'delivery'}
          onClose={() => setShowLocationModal(false)}
          onSaveLocation={(loc) => {
            setDeliveryLocation(loc);
            persistDeliveryLocation(loc);
            setShowLocationModal(false);
          }}
          currentLocation={deliveryLocation}
        />
      </View>
    </DeviceFrame>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingTop: 0,
  },
  screenContent: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  notifCard: {
    width: '100%',
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  notifHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 10,
  },
  notifTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.dark,
  },
  notifCountBadge: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  notifCountText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: '800',
  },
  clearAllText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  emptyNotifBox: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyNotifTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.dark,
    marginTop: 10,
  },
  emptyNotifSub: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
    paddingHorizontal: 16,
  },
  notifTimeText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
  },
  notifDeleteBtn: {
    padding: 6,
    marginLeft: 4,
  },
  notifClose: {
    padding: 4,
    backgroundColor: '#F1F5F9',
    borderRadius: 16,
  },
  notifItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  notifIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notifItemTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.dark,
    marginBottom: 2,
  },
  notifItemBody: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 16,
  },
});
