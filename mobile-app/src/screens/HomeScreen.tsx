import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, Platform, useWindowDimensions, Modal, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { io } from 'socket.io-client';
import { COLORS } from '../constants/theme';
import { ScreenName } from '../types';
import { APP_CONFIG } from '../constants/config';
import { TERMS_AND_CONDITIONS_20, PRIVACY_POLICY_20, LegalClause } from '../constants/legalData';
import { getNextDeliveryLabel, hasDeliveredSubscriptionOrderToday } from '../utils/subscriptionSchedule';

interface ActiveSubscription {
  siteName: string;
  liters: number;
  frequency?: 'weekly' | 'monthly';
  days: string[];
  deliverySlot?: string;
  status: 'active' | 'paused';
}

interface HomeScreenProps {
  onNavigate: (screen: ScreenName) => void;
  userEmail?: string;
}

const DEFAULT_VEHICLE_IMAGES = [
  require('../../assets/images/vehicle-bowser-1.jpeg'),
  require('../../assets/images/vehicle-bowser-2.jpeg'),
];

// In-memory cache so tab switching (Orders -> Home) renders the live price with 0ms flash
let memoryCachedFuelRate: number | null = null;
let memoryCachedRateCity: string = 'Hyderabad';

export const HomeScreen: React.FC<HomeScreenProps> = ({ onNavigate, userEmail }) => {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 768;
  const [fuelRate, setFuelRate] = useState<number | null>(memoryCachedFuelRate);
  const [rateCity, setRateCity] = useState<string>(memoryCachedRateCity);
  // Start empty — only show banner section when images exist (no hardcoded fallback)
  const [vehicleImages, setVehicleImages] = useState<any[]>([]);
  const [vehicleImgIdx, setVehicleImgIdx] = useState<number>(0);
  const [activeSubscription, setActiveSubscription] = useState<ActiveSubscription | null>(null);
  const [isTodayDelivered, setIsTodayDelivered] = useState<boolean>(false);

  // Legal Modal State (Terms & Conditions / Privacy Policy)
  const [activeLegalModal, setActiveLegalModal] = useState<'terms' | 'privacy' | null>(null);

  // Immediately load cached banners & last live diesel rate from persistent storage (0ms flash)
  useEffect(() => {
    AsyncStorage.getItem('ed_cached_rate')
      .then((cached) => {
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (parsed?.rate && !isNaN(Number(parsed.rate))) {
              const r = Number(parsed.rate);
              memoryCachedFuelRate = r;
              setFuelRate(r);
            }
            if (parsed?.city) {
              memoryCachedRateCity = parsed.city;
              setRateCity(parsed.city);
            }
          } catch {}
        }
      })
      .catch(() => {});

    AsyncStorage.getItem('ed_cached_banners')
      .then((cached) => {
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) {
              setVehicleImages(parsed);
            }
          } catch (e) {}
        }
      })
      .catch(() => {});
  }, []);

  // Fetch real-time dynamic diesel price, fleet showcase images, and user's subscription
  useEffect(() => {
    const fetchData = async () => {
      const baseUrl = APP_CONFIG.LIVE_API_BASE_URL || 'https://extradiesel.in';
      try {
        const res = await fetch(`${baseUrl}/api/settings`);
        const data = await res.json();
        if (data.success && data.settings) {
          const s = data.settings;
          if (s.dieselRate && !isNaN(Number(s.dieselRate))) {
            const liveRate = Number(s.dieselRate);
            memoryCachedFuelRate = liveRate;
            setFuelRate(liveRate);
            AsyncStorage.setItem(
              'ed_cached_rate',
              JSON.stringify({ rate: liveRate, city: s.city || rateCity })
            ).catch(() => {});
          }
          if (s.city) {
            memoryCachedRateCity = s.city;
            setRateCity(s.city);
          }
          if (Array.isArray(s.vehicleImages)) {
            if (s.vehicleImages.length > 0) {
              const parsedImages = s.vehicleImages
                .map((img: string) => {
                  if (typeof img === 'string') {
                    if (img.includes('vehicle-bowser-1.jpeg')) return DEFAULT_VEHICLE_IMAGES[0];
                    if (img.includes('vehicle-bowser-2.jpeg')) return DEFAULT_VEHICLE_IMAGES[1];
                    if (img.startsWith('http') || img.startsWith('data:')) {
                      return { uri: img };
                    }
                  }
                  return null;
                })
                .filter(Boolean);
              setVehicleImages(parsedImages);
              AsyncStorage.setItem('ed_cached_banners', JSON.stringify(parsedImages)).catch(() => {});
            } else {
              // Admin deleted all banners — hide banner section completely
              setVehicleImages([]);
              AsyncStorage.setItem('ed_cached_banners', JSON.stringify([])).catch(() => {});
            }
          }
        }
      } catch (err) {
        // Keep current state on network failure
      }

      // Fetch user's active subscription to show Today's Scheduled Refill card
      try {
        let emailToUse = userEmail;
        if (!emailToUse) {
          const stored = await AsyncStorage.getItem('ed_user_session');
          if (stored) {
            const parsedUser = JSON.parse(stored);
            emailToUse = parsedUser?.email;
          }
        }
        if (emailToUse) {
          const [subRes, ordRes] = await Promise.all([
            fetch(`${baseUrl}/api/user/subscription?email=${encodeURIComponent(emailToUse)}`),
            fetch(`${baseUrl}/api/orders?email=${encodeURIComponent(emailToUse)}`),
          ]);
          const subData = await subRes.json();
          if (subData.success && subData.subscription && subData.subscription.status !== 'cancelled') {
            setActiveSubscription(subData.subscription);
          } else {
            setActiveSubscription(null);
          }
          try {
            const ordData = await ordRes.json();
            if (ordData.success && Array.isArray(ordData.orders)) {
              setIsTodayDelivered(hasDeliveredSubscriptionOrderToday(ordData.orders));
            }
          } catch {}
        }
      } catch (err) {}
    };

    fetchData();

    // Real-time refresh when Captain marks a subscription delivery completed
    const baseUrl = APP_CONFIG.LIVE_API_BASE_URL || 'https://extradiesel.in';
    const socket = io(baseUrl, { transports: ['websocket', 'polling'] });
    socket.on('orderUpdated', () => {
      fetchData();
    });
    return () => {
      socket.disconnect();
    };
  }, [userEmail]);

  // Automatically cycle vehicle photos every 1.5 seconds
  useEffect(() => {
    if (vehicleImages.length <= 1) return;
    const timer = setInterval(() => {
      setVehicleImgIdx((prev) => (prev + 1) % vehicleImages.length);
    }, 1500);
    return () => clearInterval(timer);
  }, [vehicleImages.length]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={isDesktop ? { flexGrow: 1 } : styles.content}
    >
      <View style={isDesktop ? styles.desktopContent : undefined}>
        {/* Top Banner Row: Side by Side Boxes on Desktop, Stacked on Mobile */}
      <View style={[styles.topRow, isDesktop && styles.desktopTopRow]}>
        {/* 1. Live Diesel Rate Card (Styled exactly as requested in Screenshot 2) */}
        <TouchableOpacity
          style={[styles.dieselRateCardModern, isDesktop && styles.desktopRateCardModern]}
          onPress={() => onNavigate('order')}
          activeOpacity={0.88}
        >
          {/* Left: 3D Fuel Bowser Truck Icon in rounded box */}
          <View style={[styles.dieselThumbBox, isDesktop && styles.desktopDieselThumbBox]}>
            <Image
              source={require('../../assets/images/diesel-tanker-card-icon.png')}
              style={styles.dieselThumbImg}
              resizeMode="contain"
            />
          </View>

          {/* Middle: Title & Price */}
          <View style={styles.dieselInfoCol}>
            <Text style={[styles.dieselCardTitle, isDesktop && styles.desktopDieselCardTitle]}>Diesel</Text>
            <Text style={[styles.dieselCardPrice, isDesktop && styles.desktopDieselCardPrice]}>
              Price - {fuelRate !== null ? fuelRate.toFixed(2) : '--.--'} / 1 Liter
            </Text>
          </View>

          {/* Right: Outlined 1 L Box */}
          <View style={[styles.dieselQtyBox, isDesktop && styles.desktopDieselQtyBox]}>
            <Text style={[styles.dieselQtyText, isDesktop && styles.desktopDieselQtyText]}>1 L</Text>
          </View>
        </TouchableOpacity>

        {/* 2. Slide Images Box (Only shown if banners exist — hidden when all deleted) */}
        {vehicleImages.length > 0 && (
          <View style={[styles.heroVehicleCard, isDesktop && styles.desktopHeroVehicleCard]}>
            <Image
              source={vehicleImages[vehicleImgIdx] || vehicleImages[0]}
              style={styles.heroVehicleImage}
              resizeMode="cover"
            />
            <View style={styles.heroVehicleOverlay}>
              <View style={styles.vehicleHeaderRow}>
                <View style={styles.heroBadgeWrap}>
                  <Text style={styles.heroBadgeText}>OUR FLEET</Text>
                </View>
                <View style={styles.liveVehicleDotWrap}>
                  <View style={styles.liveVehicleDot} />
                  <Text style={styles.liveVehicleText}>Legal Metrology Certified</Text>
                </View>
              </View>

              <View style={styles.heroVehicleBottom}>
                <View style={{ flex: 1, marginRight: 14 }}>
                  <Text style={[styles.heroVehicleTitle, isDesktop && { fontSize: 19 }]}>Our Smart Mobile Bowsers</Text>
                  <Text style={[styles.heroVehicleSubtitle, isDesktop && { fontSize: 13 }]} numberOfLines={2}>
                    Automated doorstep delivery for generators, machinery & commercial fleets
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.heroVehicleBtn}
                  onPress={() => onNavigate('order')}
                  activeOpacity={0.88}
                >
                  <Text style={styles.heroVehicleBtnText}>Order Now</Text>
                  <Ionicons name="arrow-forward" size={15} color={COLORS.white} />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      </View>

      {/* Subscribed Deliveries Section (Shown below banners when user has an active subscription) */}
      {activeSubscription && activeSubscription.status === 'active' && (() => {
        const days = Array.isArray(activeSubscription.days) ? activeSubscription.days : [];
        const todayShort = new Date().toLocaleDateString('en-US', { weekday: 'short' }).toLowerCase();
        const isToday = days.some((d) => d.toLowerCase().includes(todayShort));
        const showTodayBadge = isToday && !isTodayDelivered;
        const nextLabel = getNextDeliveryLabel(days, activeSubscription.frequency || 'weekly', isTodayDelivered);
        const slotText = activeSubscription.deliverySlot || '08:00 AM - 12:00 PM';

        return (
          <View style={styles.subHomeCard}>
            <View style={styles.subHomeHeaderRow}>
              <View style={styles.subHomeTitleGroup}>
                <View style={styles.subHomeIconCircle}>
                  <Ionicons name="repeat" size={16} color={COLORS.white} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.subHomeHeading} numberOfLines={1}>Subscribed Deliveries</Text>
                  <Text style={styles.subHomeSite} numberOfLines={1}>{activeSubscription.siteName}</Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.subHomeViewBtn}
                onPress={() => onNavigate('subscription')}
                activeOpacity={0.85}
              >
                <Text style={styles.subHomeViewBtnText}>View</Text>
                <Ionicons name="chevron-forward" size={13} color={COLORS.white} />
              </TouchableOpacity>
            </View>

            <View style={styles.subHomeInfoRow}>
              {showTodayBadge ? (
                <View style={[styles.subHomeChip, styles.subHomeChipToday]}>
                  <View style={[styles.subHomeDot, { backgroundColor: '#DC2626' }]} />
                  <Text style={[styles.subHomeChipText, { color: '#B91C1C' }]} numberOfLines={1}>
                    Today • {activeSubscription.liters} L
                  </Text>
                </View>
              ) : (
                <View style={[styles.subHomeChip, styles.subHomeChipUpcoming]}>
                  <View style={[styles.subHomeDot, { backgroundColor: '#2563EB' }]} />
                  <Text style={[styles.subHomeChipText, { color: '#1D4ED8' }]} numberOfLines={1}>
                    Upcoming: {nextLabel} • {activeSubscription.liters} L
                  </Text>
                </View>
              )}

              <View style={styles.subHomeSlotPill}>
                <Ionicons name="time-outline" size={12} color="#475569" />
                <Text style={styles.subHomeSlotText} numberOfLines={1}>{slotText}</Text>
              </View>
            </View>
          </View>
        );
      })()}

      {/* Section Title */}
      <Text style={styles.sectionHeading}>Our Services</Text>

      {/* Services Grid: 4-in-a-row on Desktop, 2x2 on Mobile */}
      <View style={[styles.grid, isDesktop && styles.desktopGrid]}>
        {/* Card 1: Order Diesel */}
        <TouchableOpacity
          style={[styles.serviceCard, isDesktop && styles.desktopServiceCard]}
          onPress={() => onNavigate('order')}
          activeOpacity={0.85}
        >
          <View style={[styles.serviceIconCircle, { backgroundColor: '#FEE2E2' }]}>
            <Ionicons name="funnel" size={24} color={COLORS.primary} />
          </View>
          <Text style={styles.serviceTitle}>Order Diesel</Text>
          <Text style={styles.serviceDesc}>Fast doorstep delivery</Text>
          <View style={styles.cardArrow}>
            <Ionicons name="chevron-forward" size={16} color={COLORS.primary} />
          </View>
        </TouchableOpacity>

        {/* Card 2: Instant Delivery */}
        <TouchableOpacity
          style={[styles.serviceCard, isDesktop && styles.desktopServiceCard]}
          onPress={() => onNavigate('order')}
          activeOpacity={0.85}
        >
          <View style={[styles.serviceIconCircle, { backgroundColor: '#FEF3C7' }]}>
            <Ionicons name="flash" size={24} color="#D97706" />
          </View>
          <Text style={styles.serviceTitle}>Instant Delivery</Text>
          <Text style={styles.serviceDesc}>Express doorstep fuel</Text>
          <View style={styles.cardArrow}>
            <Ionicons name="chevron-forward" size={16} color="#D97706" />
          </View>
        </TouchableOpacity>

        {/* Card 3: Schedule Delivery */}
        <TouchableOpacity
          style={[styles.serviceCard, isDesktop && styles.desktopServiceCard]}
          onPress={() => onNavigate('subscription')}
          activeOpacity={0.85}
        >
          <View style={[styles.serviceIconCircle, { backgroundColor: '#E0E7FF' }]}>
            <Ionicons name="calendar" size={24} color="#4F46E5" />
          </View>
          <Text style={styles.serviceTitle}>Schedule Delivery</Text>
          <Text style={styles.serviceDesc}>Plan your delivery</Text>
          <View style={styles.cardArrow}>
            <Ionicons name="chevron-forward" size={16} color="#4F46E5" />
          </View>
        </TouchableOpacity>

        {/* Card 4: Track Order */}
        <TouchableOpacity
          style={[styles.serviceCard, isDesktop && styles.desktopServiceCard]}
          onPress={() => onNavigate('track')}
          activeOpacity={0.85}
        >
          <View style={[styles.serviceIconCircle, { backgroundColor: '#D1FAE5' }]}>
            <Ionicons name="location" size={24} color={COLORS.greenDark} />
          </View>
          <Text style={styles.serviceTitle}>Track Order</Text>
          <Text style={styles.serviceDesc}>Live tracking</Text>
          <View style={styles.cardArrow}>
            <Ionicons name="chevron-forward" size={16} color={COLORS.greenDark} />
          </View>
        </TouchableOpacity>
      </View>

      {/* Safety & Quality Assurance */}
      <View style={styles.assuranceCard}>
        <View style={styles.assuranceHeader}>
          <Ionicons name="shield-checkmark" size={22} color={COLORS.green} />
          <Text style={styles.assuranceTitle}>Safety & Compliance Assured</Text>
        </View>
        <Text style={styles.assuranceText}>
          Every delivery is calibrated and measured using government-stamped Legal Metrology flow meters for accurate, tamper-proof dispensing.
        </Text>
      </View>
      </View>

      {/* Desktop Website Footer (Full-bleed edge-to-edge width & flush bottom; Desktop Web only) */}
      {isDesktop && (
        <View
          style={{
            marginTop: 'auto',
            width: '100%',
            backgroundColor: '#0B1324',
            borderTopWidth: 4,
            borderTopColor: '#D50000',
            paddingTop: 44,
            paddingBottom: 28,
            paddingHorizontal: 40,
          }}
        >
          <View style={{ maxWidth: 1200, width: '100%', alignSelf: 'center' }}>
            {/* 4-Column Main Grid */}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                gap: 32,
                flexWrap: 'wrap',
              }}
            >
              {/* Col 1: Brand & Mission */}
              <View style={{ flex: 1.4, minWidth: 230 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                  <View
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: 10,
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                    }}
                  >
                    <Image
                      source={require('../../assets/images/logo.png')}
                      style={{ width: 64, height: 28 }}
                      resizeMode="contain"
                    />
                  </View>
                  <Text style={{ fontSize: 18, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.6 }}>
                    EXTRA DIESEL
                  </Text>
                </View>
                <Text style={{ fontSize: 13, color: '#CBD5E1', lineHeight: 20 }}>
                  Reliable doorstep BS-VI High-Speed Diesel delivery across Hyderabad & Telangana via Legal Metrology calibrated smart bowsers.
                </Text>
              </View>

              {/* Col 2: EXPLORE */}
              <View style={{ flex: 0.85, minWidth: 150 }}>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '800',
                    color: '#FFFFFF',
                    letterSpacing: 1,
                    marginBottom: 14,
                  }}
                >
                  EXPLORE
                </Text>
                {[
                  { label: 'Home', screen: 'home' as ScreenName },
                  { label: 'Order Diesel', screen: 'order' as ScreenName },
                  { label: 'Live Bowser Track', screen: 'track' as ScreenName },
                  { label: 'Subscriptions', screen: 'subscription' as ScreenName },
                  { label: 'My Orders', screen: 'orders' as ScreenName },
                  { label: 'GST Invoices', screen: 'invoices' as ScreenName },
                ].map((nav) => (
                  <TouchableOpacity
                    key={nav.label}
                    onPress={() => onNavigate(nav.screen)}
                    style={{ paddingVertical: 5 }}
                    activeOpacity={0.75}
                  >
                    <Text style={{ fontSize: 13, color: '#94A3B8', fontWeight: '500' }}>
                      {nav.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Col 3: SERVICES */}
              <View style={{ flex: 1, minWidth: 180 }}>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '800',
                    color: '#FFFFFF',
                    letterSpacing: 1,
                    marginBottom: 14,
                  }}
                >
                  SERVICES
                </Text>
                {[
                  { label: 'Doorstep Diesel Delivery', screen: 'order' as ScreenName },
                  { label: 'Instant Express Delivery', screen: 'order' as ScreenName },
                  { label: 'Scheduled Recurring Refills', screen: 'subscription' as ScreenName },
                  { label: 'Generator & Fleet Fueling', screen: 'order' as ScreenName },
                  { label: 'Bulk Commercial Supply (1000L+)', screen: 'order' as ScreenName },
                ].map((srv) => (
                  <TouchableOpacity
                    key={srv.label}
                    onPress={() => onNavigate(srv.screen)}
                    style={{ paddingVertical: 5 }}
                    activeOpacity={0.75}
                  >
                    <Text style={{ fontSize: 13, color: '#94A3B8', fontWeight: '500' }}>
                      {srv.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Col 4: CONTACT */}
              <View style={{ flex: 1.3, minWidth: 220 }}>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '800',
                    color: '#FFFFFF',
                    letterSpacing: 1,
                    marginBottom: 14,
                  }}
                >
                  CONTACT
                </Text>
                <View style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 9 }}>
                    <Ionicons name="location-outline" size={16} color="#EF4444" style={{ marginTop: 2 }} />
                    <Text style={{ flex: 1, fontSize: 12.5, color: '#CBD5E1', lineHeight: 18 }}>
                      12-13-829/32, Street No 1, Shiridi Sai Nagar, Tarnaka, Secunderabad, Hyderabad, Telangana - 500017
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => Linking.openURL('tel:+918500650479').catch(() => {})}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}
                  >
                    <Ionicons name="call-outline" size={15} color="#EF4444" />
                    <Text style={{ fontSize: 13, color: '#CBD5E1', fontWeight: '600' }}>
                      +91 8500650479
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => Linking.openURL('mailto:supportextradiesel@gmail.com').catch(() => {})}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}
                  >
                    <Ionicons name="mail-outline" size={15} color="#EF4444" />
                    <Text style={{ fontSize: 13, color: '#CBD5E1' }}>
                      supportextradiesel@gmail.com
                    </Text>
                  </TouchableOpacity>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                    <Ionicons name="time-outline" size={15} color="#EF4444" />
                    <Text style={{ fontSize: 12.5, color: '#94A3B8' }}>
                      24/7 Bowser Dispatch & Support
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Disclaimer & Legal Bottom Bar */}
            <View
              style={{
                borderTopWidth: 1,
                borderTopColor: 'rgba(148, 163, 184, 0.2)',
                marginTop: 32,
                paddingTop: 18,
              }}
            >
              <Text style={{ fontSize: 11.5, color: '#64748B', lineHeight: 17, marginBottom: 14 }}>
                All BS-VI High-Speed Diesel deliveries are executed via Legal Metrology calibrated smart bowsers in compliance with safety and Indian GST regulations (GSTIN: 36BHVPT9173J1Z6). Daily fuel prices are updated dynamically based on notified depot rates.
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <Text style={{ fontSize: 12, color: '#94A3B8' }}>
                  © {new Date().getFullYear()} Extra Diesel • extradiesel.in
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                  <TouchableOpacity onPress={() => setActiveLegalModal('privacy')}>
                    <Text style={{ fontSize: 12, color: '#CBD5E1', fontWeight: '600' }}>
                      Privacy Policy
                    </Text>
                  </TouchableOpacity>
                  <Text style={{ color: '#475569' }}>•</Text>
                  <TouchableOpacity onPress={() => setActiveLegalModal('terms')}>
                    <Text style={{ fontSize: 12, color: '#CBD5E1', fontWeight: '600' }}>
                      Terms of Use
                    </Text>
                  </TouchableOpacity>
                  <Text style={{ color: '#475569' }}>•</Text>
                  <TouchableOpacity
                    onPress={() => {
                      if (Platform.OS === 'web' && typeof window !== 'undefined') {
                        window.open('/account-deletion', '_blank');
                      } else {
                        Linking.openURL('https://extradiesel.in/account-deletion').catch(() => {});
                      }
                    }}
                  >
                    <Text style={{ fontSize: 12, color: '#EF4444', fontWeight: '700' }}>
                      Account Deletion
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>
        </View>
      )}

      {/* Legal Modal (Terms & Conditions / Privacy Policy) */}
      <Modal
        visible={!!activeLegalModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setActiveLegalModal(null)}
      >
        <View style={styles.legalModalOverlay}>
          <View style={[styles.legalModalCard, isDesktop && styles.desktopLegalModalCard]}>
            <View style={styles.legalModalHeader}>
              <View>
                <Text style={styles.legalModalTitle}>
                  {activeLegalModal === 'terms' ? 'Terms & Conditions' : 'Privacy Policy'}
                </Text>
                <Text style={styles.legalModalSub}>
                  Extra Diesel • Official Legal & Data Safety Policy
                </Text>
              </View>
              <TouchableOpacity
                style={styles.legalModalCloseBtn}
                onPress={() => setActiveLegalModal(null)}
              >
                <Ionicons name="close" size={20} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.legalModalBody} showsVerticalScrollIndicator={true}>
              <View style={styles.legalHeroBanner}>
                <Ionicons name="shield-checkmark" size={22} color="#DC2626" />
                <Text style={styles.legalHeroText}>
                  {activeLegalModal === 'privacy'
                    ? 'Need to delete your account & personal data? Email supportextradiesel@gmail.com or visit https://extradiesel.in/account-deletion.'
                    : 'All deliveries are executed via Legal Metrology calibrated smart bowsers in compliance with Indian safety standards.'}
                </Text>
              </View>

              {(activeLegalModal === 'terms' ? TERMS_AND_CONDITIONS_20 : PRIVACY_POLICY_20).map(
                (item: LegalClause, idx: number) => (
                  <View key={item.id || idx} style={styles.clauseItemCard}>
                    <View style={styles.clauseBadge}>
                      <Text style={styles.clauseBadgeText}>{idx + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.clauseTitle}>{item.title}</Text>
                      <Text style={styles.clauseDesc}>{item.desc}</Text>
                    </View>
                  </View>
                )
              )}
            </ScrollView>

            <View style={styles.legalModalFooter}>
              <TouchableOpacity
                style={styles.legalCloseActionBtn}
                onPress={() => setActiveLegalModal(null)}
              >
                <Text style={styles.legalCloseActionText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
    paddingBottom: Platform.OS === 'android' ? 95 : 85,
  },
  rateCard: {
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    elevation: 3,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    overflow: 'hidden',
  },
  rateLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 6,
  },
  fuelIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  rateLeftTextWrap: {
    flex: 1,
  },
  rateSubtitle: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    fontWeight: '600',
  },
  rateTitle: {
    color: COLORS.white,
    fontSize: 14.5,
    fontWeight: '800',
  },
  rateRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    flexShrink: 0,
    paddingLeft: 4,
  },
  rateValue: {
    color: COLORS.secondary,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  rateUnit: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 10.5,
    fontWeight: '700',
  },
  // Modern Diesel Card matching Screenshot 2
  dieselRateCardModern: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  desktopRateCardModern: {
    flex: 1,
    marginBottom: 0,
    paddingVertical: 18,
    paddingHorizontal: 20,
    backgroundColor: COLORS.primary,
    borderColor: '#B91C1C',
    shadowColor: COLORS.primary,
    shadowOpacity: 0.25,
    shadowRadius: 10,
  },
  desktopDieselThumbBox: {
    width: 60,
    height: 60,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(255,255,255,0.35)',
  },
  desktopDieselCardTitle: {
    color: '#FFFFFF',
    fontSize: 21,
  },
  desktopDieselCardPrice: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 14.5,
    fontWeight: '700',
  },
  desktopDieselQtyBox: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderColor: 'rgba(255,255,255,0.45)',
  },
  desktopDieselQtyText: {
    color: '#FFFFFF',
    fontSize: 15,
  },
  dieselThumbBox: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
    overflow: 'hidden',
  },
  dieselThumbImg: {
    width: 44,
    height: 44,
  },
  dieselInfoCol: {
    flex: 1,
    justifyContent: 'center',
  },
  dieselCardTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 3,
  },
  dieselCardPrice: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  dieselQtyBox: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dieselQtyText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  heroVehicleCard: {
    width: '100%',
    height: 175,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 20,
    position: 'relative',
    backgroundColor: '#0F172A',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
  },
  desktopHeroVehicleCard: {
    flex: 1.5,
    minHeight: 220,
    maxHeight: 235,
    marginBottom: 0,
    width: undefined,
  },
  heroVehicleImage: {
    width: '100%',
    height: '100%',
    position: 'absolute',
    top: 0,
    left: 0,
  },
  heroVehicleOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.44)',
    justifyContent: 'space-between',
    padding: 14,
  },
  vehicleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroBadgeWrap: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  heroBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  liveVehicleDotWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.25)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.4)',
  },
  liveVehicleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  liveVehicleText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#A7F3D0',
  },
  heroVehicleBottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  heroVehicleTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    marginBottom: 2,
  },
  heroVehicleSubtitle: {
    color: '#F1F5F9',
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  heroVehicleBtn: {
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    elevation: 3,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
  },
  heroVehicleBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  sectionHeading: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.dark,
    marginBottom: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 20,
  },
  serviceCard: {
    width: '48%',
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    elevation: 1,
  },
  serviceIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  serviceTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.dark,
    marginBottom: 2,
  },
  serviceDesc: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 10,
  },
  cardArrow: {
    alignSelf: 'flex-end',
  },
  topRow: {
    marginBottom: 16,
  },
  desktopTopRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 20,
    marginBottom: 24,
    width: '100%',
  },
  desktopContent: {
    maxWidth: 1240,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 28,
    paddingVertical: 24,
  },
  desktopHeroBanner: {
    flex: 1.6,
    marginBottom: 0,
    padding: 24,
  },
  desktopHeroTitle: {
    fontSize: 22,
    lineHeight: 28,
  },
  desktopHeroImage: {
    width: 140,
    height: 120,
  },
  desktopRateCard: {
    flex: 1,
    minHeight: 220,
    maxHeight: 235,
    paddingHorizontal: 20,
    paddingVertical: 18,
    marginBottom: 0,
    borderRadius: 18,
    justifyContent: 'space-between',
  },
  desktopRateCardContent: {
    flex: 1,
    justifyContent: 'space-between',
  },
  desktopRateTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  desktopRateMiddle: {
    marginVertical: 10,
  },
  desktopRateValue: {
    color: COLORS.secondary,
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  desktopRateUnit: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 13,
    fontWeight: '700',
  },
  desktopRateFuelType: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  desktopRateOrderBtn: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  desktopRateOrderBtnText: {
    color: COLORS.primary,
    fontSize: 13.5,
    fontWeight: '800',
  },
  qualityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  qualityBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  desktopGrid: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    gap: 16,
    marginBottom: 28,
  },
  desktopServiceCard: {
    width: undefined,
    flex: 1,
    padding: 20,
  },
  assuranceCard: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 14,
    padding: 16,
  },
  assuranceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  assuranceTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#065F46',
  },
  assuranceText: {
    fontSize: 12,
    color: '#047857',
    lineHeight: 18,
  },
  footerContainer: {
    marginTop: 24,
    paddingTop: 20,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    alignItems: 'center',
  },
  footerBrandRow: {
    alignItems: 'center',
    marginBottom: 6,
  },
  footerBrandLogo: {
    fontSize: 17,
    fontWeight: '900',
    color: '#DC2626',
    letterSpacing: 1,
  },
  footerTagline: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 2,
  },
  footerSubText: {
    fontSize: 10.5,
    color: '#94A3B8',
    textAlign: 'center',
    marginBottom: 14,
  },
  footerLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 14,
    gap: 8,
  },
  footerLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  footerLinkText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  footerLinkDivider: {
    width: 1,
    height: 14,
    backgroundColor: '#CBD5E1',
  },
  footerCopyright: {
    fontSize: 10,
    color: '#94A3B8',
    textAlign: 'center',
  },
  legalModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  legalModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    width: '100%',
    maxHeight: '88%',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  desktopLegalModalCard: {
    maxWidth: 680,
  },
  legalModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  legalModalTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
  },
  legalModalSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  legalModalCloseBtn: {
    padding: 6,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  legalModalBody: {
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  legalHeroBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  legalHeroText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#B91C1C',
    lineHeight: 17,
  },
  clauseItemCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  clauseBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  clauseBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0F172A',
  },
  clauseTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  clauseDesc: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
  },
  legalModalFooter: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  legalCloseActionBtn: {
    backgroundColor: '#DC2626',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legalCloseActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  subHomeCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 14,
    marginBottom: 18,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  subHomeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  subHomeTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  subHomeIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  subHomeHeading: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  subHomeSite: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
  subHomeViewBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 0,
  },
  subHomeViewBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  subHomeInfoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  subHomeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  subHomeChipToday: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  subHomeChipUpcoming: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  subHomeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  subHomeChipText: {
    fontSize: 12,
    fontWeight: '800',
  },
  subHomeSlotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  subHomeSlotText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#475569',
  },
});
