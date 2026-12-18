import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
  TextInput,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { io } from 'socket.io-client';
import * as Location from 'expo-location';
import { COLORS } from '../constants/theme';
import { ScreenName } from '../types';
import { APP_CONFIG } from '../constants/config';
import { sendSystemNotification } from '../services/notificationService';
import { LocationDisclosureModal, useLocationDisclosure } from '../components/LocationDisclosureModal';
import { getNextDeliveryLabel, hasDeliveredSubscriptionOrderToday } from '../utils/subscriptionSchedule';

interface SubscriptionScreenProps {
  onNavigate: (screen: ScreenName) => void;
  userEmail?: string;
  userName?: string;
  deliveryLocation?: {
    fullAddress: string;
    shortAddress?: string;
    locationLink?: string;
    lat?: number;
    lon?: number;
  };
  onOpenLocationModal?: () => void;
  onSelectOrder?: (orderId: string) => void;
}

interface DispatchedSubOrder {
  id: string;
  liters: number;
  total: number;
  status: string;
  assignedToName?: string | null;
  vehicleNumber?: string | null;
  address?: string;
  date?: string;
}

interface SubscriptionData {
  siteName: string;
  liters: number;
  frequency: 'weekly' | 'monthly';
  days: string[];
  status: 'active' | 'paused';
  nextRefill: string;
  deliverySlot?: string;
  address?: string;
  mapsLink?: string | null;
  lat?: number | null;
  lon?: number | null;
}

// Build concrete calendar schedule items for Today & Upcoming Deliveries
const getUpcomingScheduleDates = (
  days: string[],
  frequency: 'weekly' | 'monthly',
  maxItems = 5
): Array<{ key: string; isToday: boolean; dateLabel: string; tag: string }> => {
  const results: Array<{ key: string; isToday: boolean; dateLabel: string; tag: string }> = [];
  const now = new Date();
  if (frequency === 'monthly') {
    for (let m = 0; m < 3; m++) {
      const target = new Date(now.getFullYear(), now.getMonth() + (now.getDate() === 1 && m === 0 ? 0 : m + 1), 1);
      const isToday = target.toDateString() === now.toDateString();
      const dateLabel = target.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
      results.push({ key: `m-${m}`, isToday, dateLabel, tag: isToday ? 'TODAY' : 'UPCOMING' });
    }
    return results;
  }
  const normalizedDays = (days || []).map((d) => d.toLowerCase().slice(0, 3));
  if (normalizedDays.length === 0) return results;
  for (let offset = 0; offset < 21 && results.length < maxItems; offset++) {
    const dt = new Date(now);
    dt.setDate(now.getDate() + offset);
    const shortName = dt.toLocaleDateString('en-US', { weekday: 'short' }).toLowerCase();
    if (normalizedDays.includes(shortName)) {
      const isToday = offset === 0;
      const dateStr = dt.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
      results.push({
        key: `d-${offset}`,
        isToday,
        dateLabel: isToday ? `Today (${dateStr})` : offset === 1 ? `Tomorrow (${dateStr})` : dateStr,
        tag: isToday ? 'TODAY' : 'UPCOMING',
      });
    }
  }
  return results;
};

export const SubscriptionScreen: React.FC<SubscriptionScreenProps> = ({
  onNavigate,
  userEmail,
  userName,
  deliveryLocation,
  onOpenLocationModal,
  onSelectOrder,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 768;

  const [activePlan, setActivePlan] = useState<SubscriptionData | null>(null);
  const [activeDispatchedOrder, setActiveDispatchedOrder] = useState<DispatchedSubOrder | null>(null);
  const [isTodayDelivered, setIsTodayDelivered] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isCreatingOrEditing, setIsCreatingOrEditing] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [successBanner, setSuccessBanner] = useState<string>('');

  // Form Fields
  const [frequency, setFrequency] = useState<'weekly' | 'monthly'>('weekly');
  const [litersInput, setLitersInput] = useState<string>('200');
  const [selectedDays, setSelectedDays] = useState<string[]>(['Mon']);
  const [siteName, setSiteName] = useState<string>('');
  const [deliveryAddress, setDeliveryAddress] = useState<string>(deliveryLocation?.fullAddress || '');
  const [locationLink, setLocationLink] = useState<string>(deliveryLocation?.locationLink || '');
  const [pinnedLat, setPinnedLat] = useState<number | null>(deliveryLocation?.lat ?? null);
  const [pinnedLon, setPinnedLon] = useState<number | null>(deliveryLocation?.lon ?? null);
  const [pastedMapsLink, setPastedMapsLink] = useState<string>('');
  const [isResolvingLink, setIsResolvingLink] = useState<boolean>(false);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [locateStatus, setLocateStatus] = useState<string>('');
  const {
    disclosureVisible,
    confirmDisclosureBeforeRequest,
    handleAcceptDisclosure,
    handleDeclineDisclosure,
  } = useLocationDisclosure();
  const [deliverySlot, setDeliverySlot] = useState<string>('08:00 AM - 12:00 PM');
  const [availableSlots, setAvailableSlots] = useState<string[]>([
    '08:00 AM - 12:00 PM',
    '01:00 PM - 05:00 PM',
    '06:00 PM - 10:00 PM',
  ]);

  const daysOfWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const baseUrl = APP_CONFIG.LIVE_API_BASE_URL || 'https://extradiesel.in';
  const email = userEmail || 'aadhyafuels9@gmail.com';

  // Sync location when user picks or edits it in LocationModal
  useEffect(() => {
    if (deliveryLocation?.fullAddress) {
      setDeliveryAddress(deliveryLocation.fullAddress);
    }
    if (deliveryLocation?.locationLink) {
      setLocationLink(deliveryLocation.locationLink);
    }
    if (deliveryLocation?.lat !== undefined) {
      setPinnedLat(deliveryLocation.lat ?? null);
    }
    if (deliveryLocation?.lon !== undefined) {
      setPinnedLon(deliveryLocation.lon ?? null);
    }
  }, [deliveryLocation?.fullAddress, deliveryLocation?.locationLink, deliveryLocation?.lat, deliveryLocation?.lon]);

  // Load User Subscription from Backend
  const loadSubscription = async () => {
    try {
      setIsLoading(true);
      const res = await fetch(`${baseUrl}/api/user/subscription?email=${encodeURIComponent(email)}`);
      const data = await res.json();
      if (data.success && data.subscription && data.subscription.status !== 'cancelled') {
        const s = data.subscription;
        setActivePlan({
          siteName: s.siteName || 'Primary Refuel Point',
          liters: Number(s.liters) || 200,
          frequency: s.frequency === 'monthly' ? 'monthly' : 'weekly',
          days: Array.isArray(s.days) && s.days.length > 0 ? s.days : ['Mon'],
          status: s.status === 'paused' ? 'paused' : 'active',
          nextRefill: s.nextRefill || 'Upcoming Monday, 08:00 AM',
          deliverySlot: s.deliverySlot || '08:00 AM - 12:00 PM',
          address: s.address || '',
          mapsLink: s.mapsLink || null,
          lat: s.lat ?? null,
          lon: s.lon ?? null,
        });
        setSiteName(s.siteName || '');
        setLitersInput(String(s.liters || 200));
        setFrequency(s.frequency === 'monthly' ? 'monthly' : 'weekly');
        if (s.address) setDeliveryAddress(s.address);
        if (s.mapsLink) setLocationLink(s.mapsLink);
        if (s.lat !== undefined && s.lat !== null) setPinnedLat(s.lat);
        if (s.lon !== undefined && s.lon !== null) setPinnedLon(s.lon);
        if (s.deliverySlot) setDeliverySlot(s.deliverySlot);
        if (Array.isArray(s.days)) setSelectedDays(s.days);
      } else {
        setActivePlan(null);
      }

      // Also fetch active dispatched subscription order so user can track directly from SubscriptionScreen
      try {
        const ordRes = await fetch(`${baseUrl}/api/orders?email=${encodeURIComponent(email)}`);
        const ordData = await ordRes.json();
        if (ordData.success && Array.isArray(ordData.orders)) {
          const foundSubOrder = ordData.orders.find(
            (o: any) =>
              o.status !== 'delivered' &&
              o.status !== 'cancelled' &&
              ((o.paymentMethod || '').includes('Subscription Refill') ||
                (o.statusText || '').includes('Subscription Refill'))
          );
          setActiveDispatchedOrder(foundSubOrder || null);
          setIsTodayDelivered(hasDeliveredSubscriptionOrderToday(ordData.orders));
        }
      } catch {}
    } catch (e) {
      setActivePlan(null);
    } finally {
      setIsLoading(false);
    }
  };

  // Load Global Settings for dynamic delivery slots configured in Admin
  const loadDeliverySlots = async () => {
    try {
      const res = await fetch(`${baseUrl}/api/settings`);
      const data = await res.json();
      if (data.success && data.settings && Array.isArray(data.settings.deliverySlots) && data.settings.deliverySlots.length > 0) {
        setAvailableSlots(data.settings.deliverySlots);
        if (!data.settings.deliverySlots.includes(deliverySlot)) {
          setDeliverySlot(data.settings.deliverySlots[0]);
        }
      }
    } catch {}
  };

  useEffect(() => {
    loadSubscription();
    loadDeliverySlots();

    const socket = io(baseUrl, { transports: ['websocket', 'polling'] });
    socket.on('orderUpdated', () => {
      loadSubscription();
    });
    return () => {
      socket.disconnect();
    };
  }, [email]);

  const toggleDay = (day: string) => {
    if (selectedDays.includes(day)) {
      if (selectedDays.length > 1) {
        setSelectedDays(selectedDays.filter((d) => d !== day));
      }
    } else {
      setSelectedDays([...selectedDays, day]);
    }
  };

  // GPS Locate Me Handler (Identical to Checkout)
  const handleLocateMe = async () => {
    try {
      setIsLocating(true);
      setLocateStatus('Detecting precise GPS coordinates...');

      let latitude: number | null = null;
      let longitude: number | null = null;

      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
        await new Promise<void>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              latitude = pos.coords.latitude;
              longitude = pos.coords.longitude;
              resolve();
            },
            (err) => reject(err),
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
          );
        });
      } else {
        const accepted = await confirmDisclosureBeforeRequest();
        if (!accepted) {
          setLocateStatus('');
          setIsLocating(false);
          return;
        }
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permission Denied', 'Please grant location permission to auto-detect your site.');
          setIsLocating(false);
          return;
        }
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Highest,
        });
        latitude = location.coords.latitude;
        longitude = location.coords.longitude;
      }

      if (!latitude || !longitude) {
        throw new Error('Unable to acquire coordinates');
      }

      setLocateStatus('Reverse geocoding exact street & landmark...');
      const geoRes = await fetch(`${baseUrl}/api/location/reverse-geocode?lat=${latitude}&lon=${longitude}`);
      const geoData = await geoRes.json();

      let detectedAddress = '';
      if (geoData.success && geoData.location) {
        detectedAddress = geoData.location.fullAddress || geoData.location.area || '';
      } else {
        detectedAddress = `GPS Location (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`;
      }

      setDeliveryAddress(detectedAddress);
      setPinnedLat(latitude);
      setPinnedLon(longitude);
      setLocationLink(`https://maps.google.com/?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`);
      setLocateStatus('Location pinned successfully!');
      setTimeout(() => setLocateStatus(''), 4000);
    } catch (err: any) {
      setLocateStatus('Could not detect GPS location.');
      setTimeout(() => setLocateStatus(''), 3000);
    } finally {
      setIsLocating(false);
    }
  };

  // Resolve pasted Google Maps link (Identical to Checkout)
  const handleResolvePastedLink = async () => {
    const rawUrl = pastedMapsLink.trim();
    if (!rawUrl) {
      Alert.alert('Paste Link', 'Please paste a Google Maps link or coordinates.');
      return;
    }

    try {
      setIsResolvingLink(true);
      setLocateStatus('Extracting GPS site address from link...');

      const res = await fetch(`${baseUrl}/api/location/resolve-link?url=${encodeURIComponent(rawUrl)}`);
      const data = await res.json();

      const loc = data.location || data;
      if (data.success && loc && (loc.fullAddress || loc.shortAddress || (loc.lat && loc.lon))) {
        const fullAddr = loc.fullAddress || loc.shortAddress || `Site Coordinates (${loc.lat}, ${loc.lon})`;
        const shortAddr = loc.shortAddress || loc.colony || loc.area || '';
        const link = loc.mapsLink || rawUrl;

        setDeliveryAddress(fullAddr);
        setLocationLink(link);
        if (loc.lat !== undefined && loc.lon !== undefined) {
          setPinnedLat(Number(loc.lat));
          setPinnedLon(Number(loc.lon));
        }
        setLocateStatus(`📍 Pinned: ${shortAddr || fullAddr}`);
        setPastedMapsLink('');
        setTimeout(() => setLocateStatus(''), 4500);
      } else {
        const coordMatch = rawUrl.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
        if (coordMatch) {
          const lat = parseFloat(coordMatch[1]);
          const lon = parseFloat(coordMatch[2]);
          if (!isNaN(lat) && !isNaN(lon)) {
            const geoRes = await fetch(`${baseUrl}/api/location/reverse-geocode?lat=${lat}&lon=${lon}`);
            const geoData = await geoRes.json();
            const addr =
              geoData.success && geoData.location
                ? geoData.location.fullAddress || geoData.location.area
                : `GPS Site (${lat.toFixed(5)}, ${lon.toFixed(5)})`;
            setDeliveryAddress(addr);
            setPinnedLat(lat);
            setPinnedLon(lon);
            setLocationLink(`https://maps.google.com/?q=${lat.toFixed(6)},${lon.toFixed(6)}`);
            setLocateStatus(`📍 Pinned: ${addr}`);
            setPastedMapsLink('');
            setTimeout(() => setLocateStatus(''), 4500);
            return;
          }
        }
        Alert.alert('Notice', data.error || 'Could not resolve the Maps link. Please enter your address manually.');
        setLocateStatus('');
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to resolve location link.');
      setLocateStatus('');
    } finally {
      setIsResolvingLink(false);
    }
  };

  // Toggle Active / Paused
  const handleToggleStatus = async () => {
    if (!activePlan) return;
    const newStatus: 'active' | 'paused' = activePlan.status === 'active' ? 'paused' : 'active';
    try {
      const updated = { ...activePlan, status: newStatus };
      setActivePlan(updated);
      await fetch(`${baseUrl}/api/user/subscription`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, subscription: updated }),
      });
      setSuccessBanner(
        newStatus === 'active'
          ? 'Recurring refills resumed successfully!'
          : 'Subscription paused. No fuel dispatches will occur.'
      );
      setTimeout(() => setSuccessBanner(''), 4000);
    } catch (e) {}
  };

  // Cancel Subscription
  const handleCancelSubscription = () => {
    Alert.alert(
      'Cancel Subscription',
      'Are you sure you want to cancel your recurring diesel subscription plan? You can reactivate anytime.',
      [
        { text: 'Keep Active', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            try {
              await fetch(`${baseUrl}/api/user/subscription?email=${encodeURIComponent(email)}`, {
                method: 'DELETE',
              });
              setActivePlan(null);
              setIsCreatingOrEditing(false);
              setSuccessBanner('Subscription cancelled successfully.');
              setTimeout(() => setSuccessBanner(''), 4000);
            } catch (e) {
              Alert.alert('Error', 'Failed to cancel subscription.');
            }
          },
        },
      ]
    );
  };

  // Save New or Edited Subscription Plan
  const handleSaveSubscription = async () => {
    const numericLiters = parseInt(litersInput, 10);
    if (isNaN(numericLiters) || numericLiters < 1) {
      Alert.alert('Invalid Liters', 'Please enter a valid quantity of 1 Liter or more.');
      return;
    }
    if (!siteName.trim()) {
      Alert.alert('Required', 'Please enter the delivery site name or DG set identifier.');
      return;
    }
    if (!deliveryAddress.trim()) {
      Alert.alert('Location Required', 'Please pin or enter your exact delivery site address so our bowser can navigate accurately.');
      return;
    }

    setIsSaving(true);
    try {
      const resolvedMapsLink =
        locationLink ||
        (pinnedLat !== null && pinnedLon !== null
          ? `https://maps.google.com/?q=${pinnedLat.toFixed(6)},${pinnedLon.toFixed(6)}`
          : null);

      const updatedSub: SubscriptionData = {
        siteName: siteName.trim(),
        liters: numericLiters,
        frequency,
        days: frequency === 'weekly' ? selectedDays : ['1st of Month'],
        status: 'active',
        deliverySlot,
        address: deliveryAddress.trim(),
        mapsLink: resolvedMapsLink,
        lat: pinnedLat,
        lon: pinnedLon,
        nextRefill:
          frequency === 'weekly'
            ? `Upcoming ${selectedDays[0] || 'Monday'}, ${deliverySlot.split('-')[0].trim()}`
            : `1st of next month, ${deliverySlot.split('-')[0].trim()}`,
      };

      const res = await fetch(`${baseUrl}/api/user/subscription`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, subscription: updatedSub }),
      });

      const data = await res.json();
      if (data.success) {
        setActivePlan(updatedSub);
        setIsCreatingOrEditing(false);
        setSuccessBanner(
          `Subscription Activated: ${numericLiters}L (${frequency.toUpperCase()}) for "${siteName.trim()}".`
        );
        setTimeout(() => setSuccessBanner(''), 5000);

        // Trigger system status bar notification
        sendSystemNotification(
          '⛽ Fuel Subscription Activated!',
          `Recurring ${numericLiters}L (${frequency.toUpperCase()}) refill scheduled for "${siteName.trim()}".`,
          'subscription'
        ).catch(() => {});
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to save subscription. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        isDesktop && { maxWidth: 880, width: '100%', alignSelf: 'center', paddingVertical: 24 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Banner */}
      <View style={styles.heroBanner}>
        <View style={styles.bannerIconWrap}>
          <Ionicons name="repeat" size={24} color={COLORS.white} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bannerTitle}>Never Run Out of Diesel</Text>
          <Text style={styles.bannerSubtitle}>
            Automated recurring fuel refills for continuous DG sets, heavy machinery, and fleet operations.
          </Text>
        </View>
      </View>

      {/* Success Notification */}
      {successBanner ? (
        <View style={styles.successCard}>
          <Ionicons name="checkmark-circle" size={20} color="#059669" />
          <Text style={styles.successCardText}>{successBanner}</Text>
        </View>
      ) : null}

      {/* Loading Indicator */}
      {isLoading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.loadingText}>Checking subscription status...</Text>
        </View>
      ) : isCreatingOrEditing ? (
        /* =========================================================================
           CREATE OR EDIT SUBSCRIPTION FORM
           ========================================================================= */
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>
              {activePlan ? 'Edit Subscription Parameters' : 'Setup New Fuel Subscription'}
            </Text>
            {activePlan && (
              <TouchableOpacity onPress={() => setIsCreatingOrEditing(false)}>
                <Text style={styles.cancelLinkText}>Cancel Edit</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Delivery Site / DG Set Name */}
          <View style={styles.formGroup}>
            <Text style={styles.fieldLabel}>Delivery Site / Generator Unit *</Text>
            <TextInput
              style={styles.textInput}
              value={siteName}
              onChangeText={setSiteName}
              placeholder="e.g. Primary 250kVA Generator / Warehouse Fleet"
            />
          </View>

          {/* Delivery Site & GPS Pin (Exact same experience as Checkout) */}
          <View style={styles.formGroup}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={[styles.fieldLabel, { marginBottom: 0 }]}>Delivery Site & GPS Pin *</Text>
              {deliveryAddress ? (
                <View style={styles.gpsPinnedBadge}>
                  <Ionicons name="checkmark-circle" size={12} color="#059669" />
                  <Text style={styles.gpsPinnedBadgeText}>Pinned</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.locateRow}>
              <TouchableOpacity
                style={styles.locateMeBtn}
                onPress={handleLocateMe}
                disabled={isLocating}
                activeOpacity={0.8}
              >
                {isLocating ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <Ionicons name="navigate" size={16} color={COLORS.white} />
                )}
                <Text style={styles.locateMeBtnText}>
                  {isLocating ? 'Locating...' : 'Use Current Location (GPS)'}
                </Text>
              </TouchableOpacity>

              {onOpenLocationModal && (
                <TouchableOpacity
                  style={styles.pinLocationBtn}
                  onPress={onOpenLocationModal}
                  activeOpacity={0.75}
                >
                  <Ionicons name="map-outline" size={15} color={COLORS.primary} />
                  <Text style={styles.pinLocationBtnText}>Pin Details</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Paste Google Maps Link Sub-bar */}
            <View style={styles.pasteLinkRow}>
              <TextInput
                style={styles.pasteLinkInput}
                placeholder="Or paste Google Maps location link..."
                placeholderTextColor="#94A3B8"
                value={pastedMapsLink}
                onChangeText={setPastedMapsLink}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={[
                  styles.pasteLinkBtn,
                  (!pastedMapsLink.trim() || isResolvingLink) && styles.pasteLinkBtnDisabled,
                ]}
                onPress={handleResolvePastedLink}
                disabled={!pastedMapsLink.trim() || isResolvingLink}
                activeOpacity={0.8}
              >
                {isResolvingLink ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.pasteLinkBtnText}>Fetch</Text>
                )}
              </TouchableOpacity>
            </View>

            {locateStatus ? (
              <Text style={styles.locateStatusText}>{locateStatus}</Text>
            ) : null}

            <View style={{ marginTop: 10 }}>
              <Text style={styles.fieldLabel}>Delivery Site Address *</Text>
              <TextInput
                style={[styles.textInput, { minHeight: 72, textAlignVertical: 'top' }]}
                value={deliveryAddress}
                onChangeText={setDeliveryAddress}
                multiline
                placeholder="Enter or GPS-pin site address (Door/Plot, Road, Landmark, Area, City, Pincode)"
              />
            </View>

            <View style={{ marginTop: 10 }}>
              <Text style={styles.fieldLabel}>GPS Location Link (Google Maps)</Text>
              <TextInput
                style={styles.textInput}
                value={locationLink}
                onChangeText={setLocationLink}
                placeholder="https://maps.google.com/?q=lat,lon"
                autoCapitalize="none"
              />
            </View>
          </View>

          {/* Delivery Frequency: ONLY WEEKLY & MONTHLY */}
          <View style={styles.formGroup}>
            <Text style={styles.fieldLabel}>Delivery Frequency *</Text>
            <View style={styles.freqRow}>
              <TouchableOpacity
                style={[styles.freqBtn, frequency === 'weekly' && styles.freqBtnActive]}
                onPress={() => setFrequency('weekly')}
                activeOpacity={0.8}
              >
                <Text style={[styles.freqBtnText, frequency === 'weekly' && styles.freqBtnTextActive]}>
                  WEEKLY
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.freqBtn, frequency === 'monthly' && styles.freqBtnActive]}
                onPress={() => setFrequency('monthly')}
                activeOpacity={0.8}
              >
                <Text style={[styles.freqBtnText, frequency === 'monthly' && styles.freqBtnTextActive]}>
                  MONTHLY
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Days of Week (When Weekly is Selected) */}
          {frequency === 'weekly' && (
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Preferred Delivery Days *</Text>
              <View style={styles.daysGrid}>
                {daysOfWeek.map((day) => {
                  const isSelected = selectedDays.includes(day);
                  return (
                    <TouchableOpacity
                      key={day}
                      style={[styles.dayCircle, isSelected && styles.dayCircleActive]}
                      onPress={() => toggleDay(day)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.dayText, isSelected && styles.dayTextActive]}>{day}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.helperText}>Selected Days: {selectedDays.join(', ')}</Text>
            </View>
          )}

          {/* Recurring Fuel Quantity (Manual Input from 1 Liter upwards) */}
          <View style={styles.formGroup}>
            <Text style={styles.fieldLabel}>Recurring Fuel Quantity (Per Dispatch) *</Text>
            <View style={styles.qtyInputRow}>
              <TextInput
                style={[styles.textInput, styles.qtyTextInput]}
                value={litersInput}
                onChangeText={setLitersInput}
                keyboardType="number-pad"
                placeholder="200"
              />
              <Text style={styles.litersUnitText}>Liters (BS-VI)</Text>
            </View>
            <Text style={styles.helperText}>Enter any quantity from 1 Liter upwards.</Text>
          </View>

          {/* Delivery Slot (Dynamically loaded from Admin Console) */}
          <View style={styles.formGroup}>
            <Text style={styles.fieldLabel}>Preferred Delivery Window</Text>
            <View style={styles.slotPillRow}>
              {availableSlots.map((slot) => (
                <TouchableOpacity
                  key={slot}
                  style={[styles.slotPill, deliverySlot === slot && styles.slotPillActive]}
                  onPress={() => setDeliverySlot(slot)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.slotPillText, deliverySlot === slot && styles.slotPillTextActive]}>
                    {slot}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Action Buttons */}
          <TouchableOpacity
            style={styles.saveBtn}
            onPress={handleSaveSubscription}
            disabled={isSaving}
            activeOpacity={0.85}
          >
            {isSaving ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={20} color={COLORS.white} />
                <Text style={styles.saveBtnText}>
                  {activePlan ? 'Update Subscription Plan' : 'Confirm & Activate Subscription'}
                </Text>
              </>
            )}
          </TouchableOpacity>

          {!activePlan && (
            <TouchableOpacity
              style={styles.cancelSecondaryBtn}
              onPress={() => setIsCreatingOrEditing(false)}
            >
              <Text style={styles.cancelSecondaryBtnText}>Back to Subscriptions</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : activePlan ? (
        /* =========================================================================
           ACTIVE SUBSCRIPTION PLAN DETAILS (When User has an Active Subscription)
           ========================================================================= */
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Current Active Plan</Text>
            <TouchableOpacity
              style={[styles.statusTogglePill, activePlan.status === 'paused' && { backgroundColor: '#FEE2E2' }]}
              onPress={handleToggleStatus}
              activeOpacity={0.7}
            >
              <View
                style={[
                  styles.statusDot,
                  activePlan.status === 'paused' && { backgroundColor: '#EF4444' },
                ]}
              />
              <Text
                style={[
                  styles.statusToggleText,
                  activePlan.status === 'paused' && { color: '#DC2626' },
                ]}
              >
                {activePlan.status === 'active' ? 'ACTIVE • Pause' : 'PAUSED • Resume'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.activePlanBox}>
            <View style={styles.activePlanHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.activePlanName}>{activePlan.siteName}</Text>
                <Text style={styles.activePlanMeta}>
                  {activePlan.liters} Liters • {activePlan.frequency.toUpperCase()} • Every{' '}
                  {activePlan.days.join(' & ')}
                </Text>
              </View>
              <View
                style={[
                  styles.activeBadge,
                  activePlan.status === 'paused' && { backgroundColor: '#FEE2E2' },
                ]}
              >
                <Text
                  style={[
                    styles.activeBadgeText,
                    activePlan.status === 'paused' && { color: '#DC2626' },
                  ]}
                >
                  {activePlan.status === 'active' ? 'ACTIVE' : 'PAUSED'}
                </Text>
              </View>
            </View>

            <Text style={styles.nextDate}>
              {activePlan.status === 'active'
                ? `Next Delivery: ${getNextDeliveryLabel(activePlan.days, activePlan.frequency, isTodayDelivered)} • ${activePlan.deliverySlot || deliverySlot}`
                : 'Refills temporarily paused. Tap resume anytime.'}
            </Text>
            {!!activePlan.address && (
              <View style={styles.activeAddressRow}>
                <Ionicons name="location-outline" size={14} color="#475569" style={{ marginTop: 1 }} />
                <Text style={styles.activeAddressText} numberOfLines={2}>
                  {activePlan.address}
                </Text>
                {(activePlan.mapsLink || (activePlan.lat && activePlan.lon)) && (
                  <View style={styles.activeGpsBadge}>
                    <Text style={styles.activeGpsBadgeText}>GPS</Text>
                  </View>
                )}
              </View>
            )}
          </View>

          {/* Today & Upcoming Scheduled Deliveries List */}
          {activePlan.status === 'active' && (() => {
            const scheduleItems = getUpcomingScheduleDates(activePlan.days, activePlan.frequency, 5);
            if (scheduleItems.length === 0) return null;
            return (
              <View style={styles.scheduleListWrap}>
                <Text style={styles.scheduleListTitle}>Today & Upcoming Deliveries</Text>
                {scheduleItems.map((item) => {
                  const deliveredToday = item.isToday && isTodayDelivered;
                  return (
                    <View
                      key={item.key}
                      style={[
                        styles.scheduleRow,
                        item.isToday && !deliveredToday && styles.scheduleRowToday,
                        deliveredToday && styles.scheduleRowDelivered,
                      ]}
                    >
                      <View
                        style={[
                          styles.scheduleTag,
                          deliveredToday
                            ? styles.scheduleTagDelivered
                            : item.isToday
                              ? styles.scheduleTagToday
                              : styles.scheduleTagUpcoming,
                        ]}
                      >
                        {deliveredToday && (
                          <Ionicons name="checkmark-circle" size={12} color="#15803D" />
                        )}
                        <Text
                          style={[
                            styles.scheduleTagText,
                            deliveredToday
                              ? { color: '#15803D' }
                              : item.isToday
                                ? { color: '#B91C1C' }
                                : { color: '#1D4ED8' },
                          ]}
                        >
                          {deliveredToday ? 'DELIVERED' : item.tag}
                        </Text>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={[
                            styles.scheduleDateText,
                            deliveredToday && { color: '#065F46' },
                          ]}
                          numberOfLines={1}
                        >
                          {item.dateLabel}
                        </Text>
                        <Text
                          style={[
                            styles.scheduleSlotText,
                            deliveredToday && { color: '#047857' },
                          ]}
                          numberOfLines={1}
                        >
                          {activePlan.liters} L Diesel • {activePlan.deliverySlot || deliverySlot}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            );
          })()}

          <View style={styles.activeActionsRow}>
            <TouchableOpacity
              style={styles.editParametersBtn}
              onPress={() => setIsCreatingOrEditing(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="create-outline" size={16} color={COLORS.primary} />
              <Text style={styles.editParametersBtnText}>Edit Parameters</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelPlanBtn}
              onPress={handleCancelSubscription}
              activeOpacity={0.8}
            >
              <Ionicons name="trash-outline" size={16} color="#DC2626" />
              <Text style={styles.cancelPlanBtnText}>Cancel Plan</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        /* =========================================================================
           NO SUBSCRIPTION EMPTY STATE (For New Users with No Plan)
           ========================================================================= */
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="calendar-outline" size={38} color="#94A3B8" />
          </View>
          <Text style={styles.emptyTitle}>No Active Subscription Yet</Text>
          <Text style={styles.emptySubtitle}>
            Never worry about running out of diesel. Schedule automated recurring refills for your generators, construction machinery, or vehicle fleets.
          </Text>

          <TouchableOpacity
            style={styles.setupSubBtn}
            onPress={() => setIsCreatingOrEditing(true)}
            activeOpacity={0.85}
          >
            <Ionicons name="add-circle-outline" size={20} color={COLORS.white} />
            <Text style={styles.setupSubBtnText}>Setup Recurring Fuel Subscription</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Benefits Card */}
      <View style={styles.card}>
        <Text style={styles.benefitsTitle}>Subscription Privileges</Text>
        <View style={styles.benefitItem}>
          <Ionicons name="shield-checkmark" size={18} color="#16A34A" />
          <Text style={styles.benefitText}>Guaranteed Priority Bowser Dispatch during peak grid power outages</Text>
        </View>
        <View style={styles.benefitItem}>
          <Ionicons name="time" size={18} color="#2563EB" />
          <Text style={styles.benefitText}>Dedicated recurring delivery time slots (Morning, Afternoon, Evening)</Text>
        </View>
        <View style={styles.benefitItem}>
          <Ionicons name="receipt" size={18} color="#D97706" />
          <Text style={styles.benefitText}>Automated GST tax invoices delivered immediately after each refuel</Text>
        </View>
      </View>

      {/* Active Dispatched Subscription Order Card (Shown when Admin dispatches / assigns a Captain) */}
      {activeDispatchedOrder && (
        <View style={styles.dispatchedOrderCard}>
          <View style={styles.dispatchedOrderHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
              <View style={styles.dispatchedOrderIcon}>
                <Ionicons name="navigate" size={18} color={COLORS.white} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.dispatchedOrderTitle} numberOfLines={1}>
                  Active Refill Dispatch #{activeDispatchedOrder.id}
                </Text>
                <Text style={styles.dispatchedOrderSub} numberOfLines={1}>
                  {activeDispatchedOrder.liters} L Diesel • ₹{Number(activeDispatchedOrder.total || 0).toFixed(0)}
                </Text>
              </View>
            </View>
            <View style={styles.dispatchedStatusPill}>
              <Text style={styles.dispatchedStatusText}>
                {activeDispatchedOrder.status === 'out_for_delivery'
                  ? 'EN ROUTE'
                  : activeDispatchedOrder.status === 'arrived'
                  ? 'ARRIVED'
                  : activeDispatchedOrder.assignedToName
                  ? 'ASSIGNED'
                  : 'SCHEDULED'}
              </Text>
            </View>
          </View>

          {activeDispatchedOrder.assignedToName ? (
            <View style={styles.dispatchedCaptainRow}>
              <Ionicons name="person-circle-outline" size={16} color="#059669" />
              <Text style={styles.dispatchedCaptainText} numberOfLines={1}>
                Captain: {activeDispatchedOrder.assignedToName}
                {activeDispatchedOrder.vehicleNumber ? ` (${activeDispatchedOrder.vehicleNumber})` : ''}
              </Text>
            </View>
          ) : (
            <Text style={styles.dispatchedWaitingText}>
              Bowser scheduled • Captain assignment in progress
            </Text>
          )}

          <TouchableOpacity
            style={styles.dispatchedTrackBtn}
            onPress={() => {
              onSelectOrder?.(activeDispatchedOrder.id);
              onNavigate('track');
            }}
            activeOpacity={0.85}
          >
            <Ionicons name="location" size={16} color={COLORS.white} />
            <Text style={styles.dispatchedTrackBtnText}>Track Bowser Order</Text>
            <Ionicons name="arrow-forward" size={15} color={COLORS.white} />
          </TouchableOpacity>
        </View>
      )}

      {/* Clear English Policy Note at End of Page */}
      <View style={styles.policyNoteCard}>
        <View style={styles.policyNoteHeader}>
          <Ionicons name="information-circle" size={20} color="#2563EB" />
          <Text style={styles.policyNoteTitle}>Subscription Payment Policy</Text>
        </View>
        <Text style={styles.policyNoteBody}>
          Note: No upfront payment is required to activate a subscription plan. Fuel charges will be invoiced and payable only upon actual doorstep bowser dispensing. You can pause or cancel your recurring schedule anytime with zero cancellation fees.
        </Text>
      </View>
      <LocationDisclosureModal
        visible={disclosureVisible}
        mode="foreground"
        onAccept={handleAcceptDisclosure}
        onDecline={handleDeclineDisclosure}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 16,
    paddingBottom: Platform.OS === 'android' ? 100 : 85,
  },
  heroBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
  },
  bannerIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.white,
  },
  bannerSubtitle: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 2,
    lineHeight: 16,
  },
  successCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  successCardText: {
    fontSize: 13,
    color: '#065F46',
    fontWeight: '600',
    flex: 1,
  },
  loadingWrap: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.dark,
    flex: 1,
  },
  cancelLinkText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '700',
  },
  formGroup: {
    marginBottom: 16,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.dark,
  },
  freqRow: {
    flexDirection: 'row',
    gap: 10,
  },
  freqBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  freqBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  freqBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#64748B',
  },
  freqBtnTextActive: {
    color: COLORS.white,
  },
  daysGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  dayCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dayCircleActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  dayText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  dayTextActive: {
    color: COLORS.white,
  },
  helperText: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 6,
    fontWeight: '500',
  },
  qtyInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  qtyTextInput: {
    width: 140,
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  litersUnitText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.dark,
  },
  slotPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  slotPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  slotPillActive: {
    backgroundColor: '#FEF2F2',
    borderColor: COLORS.primary,
  },
  slotPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  slotPillTextActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  saveBtnText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '800',
  },
  cancelSecondaryBtn: {
    alignItems: 'center',
    paddingVertical: 12,
    marginTop: 6,
  },
  cancelSecondaryBtnText: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.dark,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
    maxWidth: 420,
  },
  setupSubBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  setupSubBtnText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '800',
  },
  statusTogglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  statusToggleText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#065F46',
  },
  activePlanBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  activePlanHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  activePlanName: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.dark,
  },
  activePlanMeta: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '600',
  },
  activeBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  activeBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#065F46',
  },
  nextDate: {
    fontSize: 12.5,
    color: COLORS.primary,
    fontWeight: '700',
    marginTop: 10,
  },
  activeActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  editParametersBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    borderRadius: 10,
    paddingVertical: 10,
  },
  editParametersBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  cancelPlanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FFE4E6',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  cancelPlanBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#DC2626',
  },
  benefitsTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.dark,
    marginBottom: 10,
  },
  benefitItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  benefitText: {
    fontSize: 12.5,
    color: '#475569',
    flex: 1,
    lineHeight: 18,
  },
  policyNoteCard: {
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginBottom: 16,
  },
  policyNoteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  policyNoteTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#1E40AF',
  },
  policyNoteBody: {
    fontSize: 12.5,
    color: '#1E3A8A',
    lineHeight: 18,
  },
  scheduleListWrap: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 8,
  },
  scheduleListTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 2,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  scheduleRowToday: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  scheduleRowDelivered: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  scheduleTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    flexShrink: 0,
  },
  scheduleTagToday: {
    backgroundColor: '#FEE2E2',
  },
  scheduleTagDelivered: {
    backgroundColor: '#DCFCE7',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  scheduleTagUpcoming: {
    backgroundColor: '#DBEAFE',
  },
  scheduleTagText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  scheduleDateText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  scheduleSlotText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 1,
  },
  pinLocationBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  pinLocationBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.primary,
  },
  gpsPinnedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  gpsPinnedBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#059669',
  },
  locateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  locateMeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0F172A',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  locateMeBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  pasteLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pasteLinkInput: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 12.5,
    color: '#0F172A',
  },
  pasteLinkBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pasteLinkBtnDisabled: {
    backgroundColor: '#CBD5E1',
  },
  pasteLinkBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  locateStatusText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#059669',
    marginTop: 6,
  },
  activeAddressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  activeAddressText: {
    flex: 1,
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
    lineHeight: 17,
  },
  activeGpsBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  activeGpsBadgeText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#15803D',
  },
  dispatchedOrderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#FECACA',
    padding: 15,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 5,
  },
  dispatchedOrderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  dispatchedOrderIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  dispatchedOrderTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  dispatchedOrderSub: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
    marginTop: 1,
  },
  dispatchedStatusPill: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    flexShrink: 0,
  },
  dispatchedStatusText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#059669',
  },
  dispatchedCaptainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 12,
  },
  dispatchedCaptainText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
    flex: 1,
  },
  dispatchedWaitingText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 12,
  },
  dispatchedTrackBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 11,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  dispatchedTrackBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
});
