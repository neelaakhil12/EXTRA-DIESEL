import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
  useWindowDimensions,
  Linking,
  Modal,
  Image,
  Alert,
} from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';
import { ScreenName } from '../types';
import { APP_CONFIG } from '../constants/config';
import { EXTRA_DIESEL_LOGO_BASE64 } from '../constants/logoBase64';

interface OrderItem {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  date: string;
  liters: number;
  total: number;
  fuelRate?: number;
  deliveryFee?: number;
  tax?: number;
  status: string;
  statusText?: string;
  address: string;
  slot?: string;
  paymentMethod?: string;
  paymentStatus?: string;
}

interface UserSubscription {
  siteName: string;
  liters: number;
  frequency: 'weekly' | 'monthly';
  days: string[];
  status: 'active' | 'paused';
  nextRefill?: string;
  deliverySlot?: string;
}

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

interface MyOrdersScreenProps {
  onNavigate: (screen: ScreenName) => void;
  onSelectOrder: (orderId: string) => void;
  mode?: 'orders' | 'invoices';
  currentUser?: { name: string; email: string; phone?: string };
}

export const MyOrdersScreen: React.FC<MyOrdersScreenProps> = ({
  onNavigate,
  onSelectOrder,
  mode = 'orders',
  currentUser,
}) => {
  const { width, height } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 768;
  const isInvoiceMode = mode === 'invoices';

  const [tab, setTab] = useState<'all' | 'pending' | 'delivered' | 'subscribed' | 'cancelled'>('all');
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [userSubscription, setUserSubscription] = useState<UserSubscription | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedInvoice, setSelectedInvoice] = useState<OrderItem | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [invoiceDetails, setInvoiceDetails] = useState({
    companyName: 'Extra Diesel',
    gstin: '36BHVPT9173J1Z6',
    address: '12-13-829/32, Street No 1, Shiridi Sai Nagar, Tarnaka, Secunderabad, Hyderabad, Telangana - 500017',
    phone: '8500650479',
    email: 'supportextradiesel@gmail.com',
  });

  const baseUrl = APP_CONFIG.LIVE_API_BASE_URL || 'https://extradiesel.in';

  // Fetch real orders & user subscription from backend
  const fetchOrders = async () => {
    try {
      setIsLoading(true);
      const emailParam = currentUser?.email ? `email=${encodeURIComponent(currentUser.email)}` : 'all=true';
      const res = await fetch(`${baseUrl}/api/orders?${emailParam}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.orders)) {
        setOrders(data.orders);
      }
      try {
        const settingsRes = await fetch(`${baseUrl}/api/settings`);
        const settingsData = await settingsRes.json();
        if (settingsData.success && settingsData.settings?.invoiceDetails) {
          const inv = settingsData.settings.invoiceDetails;
          setInvoiceDetails((prev) => ({
            companyName: inv.companyName || prev.companyName,
            gstin: inv.gstin || prev.gstin,
            address: inv.address || prev.address,
            phone: inv.phone || prev.phone,
            email: inv.email || prev.email,
          }));
        }
      } catch {}
      if (!isInvoiceMode && currentUser?.email) {
        try {
          const subRes = await fetch(`${baseUrl}/api/user/subscription?email=${encodeURIComponent(currentUser.email)}`);
          const subData = await subRes.json();
          if (subData.success && subData.subscription && subData.subscription.status !== 'cancelled') {
            setUserSubscription(subData.subscription);
          } else {
            setUserSubscription(null);
          }
        } catch {}
      }
    } catch (e) {
      // Keep empty or fallback
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [currentUser?.email]);

  const filteredOrders = orders.filter((o) => {
    if (isInvoiceMode && o.status === 'cancelled') return false;
    if (tab === 'pending') return o.status === 'out_for_delivery' || o.status === 'pending' || o.status === 'confirmed' || o.status === 'assigned';
    if (tab === 'delivered') return o.status === 'delivered';
    if (tab === 'cancelled') return o.status === 'cancelled';
    return true;
  });

  // Short status badge helper to prevent overflowing out of the card
  const getStatusBadge = (status: string) => {
    if (status === 'cancelled') {
      return { label: 'Order Cancelled', bg: '#FEE2E2', text: '#DC2626', border: '#FECACA' };
    }
    if (status === 'delivered') {
      return { label: 'Delivered', bg: '#ECFDF5', text: '#059669', border: '#A7F3D0' };
    }
    if (status === 'out_for_delivery') {
      return { label: 'Out for Delivery', bg: '#FEF2F2', text: '#DC2626', border: '#FECACA' };
    }
    if (status === 'assigned') {
      return { label: 'Bowser Assigned', bg: '#EFF6FF', text: '#2563EB', border: '#BFDBFE' };
    }
    if (status === 'confirmed') {
      return { label: 'Order Confirmed', bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' };
    }
    return { label: 'Pending Confirmation', bg: '#FFFBEB', text: '#D97706', border: '#FDE68A' };
  };

  // Generate real PDF file on device using expo-print and share/download
  const handleDownloadPdf = async (order: OrderItem) => {
    try {
      setIsDownloading(true);

      // On Web: Trigger direct download via browser endpoint
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open(`${baseUrl}/api/invoice/${order.id}/html?download=1`, '_blank');
        setIsDownloading(false);
        return;
      }

      const fuelTotal = (Number(order.liters) || 200) * (Number(order.fuelRate) || 94.50);
      const delFee = Number(order.deliveryFee) || 0;
      const taxAmt = Number(order.tax) || 0;
      const cgst = (taxAmt / 2).toFixed(2);
      const sgst = (taxAmt / 2).toFixed(2);
      const grandTotal = Number(order.total) || (fuelTotal + delFee + taxAmt);
      const customerName = order.name || currentUser?.name || 'Valued Customer';
      const customerPhone = order.phone || currentUser?.phone || '+91 9989551305';
      const customerEmail = order.email || currentUser?.email || 'customer@example.com';

      const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tax Invoice #${order.id}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background: #FFFFFF; color: #0F172A; padding: 24px; font-size: 13px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2.5px solid #DC2626; padding-bottom: 16px; margin-bottom: 20px; }
    .brand-title { font-size: 24px; font-weight: 900; color: #DC2626; }
    .brand-sub { font-size: 11px; color: #64748B; font-weight: 600; margin-top: 3px; }
    .brand-cert { font-size: 11px; color: #059669; font-weight: 700; margin-top: 3px; }
    .inv-meta { text-align: right; }
    .inv-title { font-size: 20px; font-weight: 900; color: #0F172A; }
    .inv-num { font-size: 14px; font-weight: 800; color: #DC2626; margin-top: 2px; }
    .inv-date { font-size: 12px; color: #64748B; margin-top: 2px; }
    .badge-paid { display: inline-block; background: #DCFCE7; color: #15803D; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 800; margin-top: 6px; }
    .parties { display: flex; justify-content: space-between; gap: 20px; margin-bottom: 20px; padding: 16px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 12px; }
    .party-col { flex: 1; }
    .party-lbl { font-size: 10px; font-weight: 800; color: #94A3B8; text-transform: uppercase; margin-bottom: 6px; letter-spacing: 0.5px; }
    .party-name { font-size: 14px; font-weight: 800; color: #0F172A; }
    .party-info { font-size: 12px; color: #475569; margin-top: 3px; line-height: 18px; }
    .items-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; border: 1px solid #E2E8F0; border-radius: 8px; overflow: hidden; }
    .items-table th { background: #0F172A; color: #FFFFFF; font-size: 11px; font-weight: 800; text-transform: uppercase; padding: 12px 14px; text-align: left; }
    .items-table td { padding: 12px 14px; border-bottom: 1px solid #E2E8F0; font-size: 12.5px; }
    .items-table td.num { text-align: right; font-weight: 600; }
    .items-table th.num { text-align: right; }
    .totals-wrap { display: flex; justify-content: flex-end; margin-bottom: 20px; }
    .totals-box { width: 320px; }
    .total-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 12.5px; color: #475569; }
    .total-row.grand { border-top: 2px solid #0F172A; padding-top: 10px; margin-top: 6px; font-size: 16px; font-weight: 900; color: #0F172A; }
    .total-row.grand .val { color: #DC2626; }
    .compliance { padding: 12px 14px; background: #FEF2F2; border-left: 4px solid #DC2626; border-radius: 6px; font-size: 11px; color: #991B1B; line-height: 16px; margin-bottom: 24px; }
    .footer { display: flex; justify-content: space-between; align-items: flex-end; padding-top: 16px; border-top: 1px dashed #CBD5E1; }
    .footer-note { font-size: 11px; color: #94A3B8; line-height: 16px; }
    .sign-stamp { text-align: right; font-size: 12px; font-weight: 800; color: #0F172A; }
  </style>
</head>
<body>
  <div class="header">
    <div style="display: flex; align-items: center; gap: 14px;">
      <img src="data:image/png;base64,${EXTRA_DIESEL_LOGO_BASE64}" alt="EXTRA DIESEL" style="width: 52px; height: 52px; object-fit: contain;" />
      <div>
        <div class="brand-title">${(invoiceDetails.companyName || 'EXTRA DIESEL').toUpperCase()}</div>
        <div class="brand-sub">${invoiceDetails.companyName || 'Extra Diesel'} • Doorstep Fueling Bowser Fleet</div>
        <div class="brand-cert">✓ Legal Metrology Verified</div>
      </div>
    </div>
    <div class="inv-meta">
      <div class="inv-title">TAX INVOICE</div>
      <div class="inv-num">#INV-${order.id}</div>
      <div class="inv-date">Date: ${order.date || new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })}</div>
      <div class="badge-paid">✓ PAYMENT VERIFIED</div>
    </div>
  </div>

  <div class="parties">
    <div class="party-col">
      <div class="party-lbl">Supplier / Seller Details</div>
      <div class="party-name">${invoiceDetails.companyName || 'Extra Diesel'}</div>
      <div class="party-info"><strong>GSTIN:</strong> ${invoiceDetails.gstin || '36BHVPT9173J1Z6'}</div>
      <div class="party-info">${invoiceDetails.address || '12-13-829/32, Street No 1, Shiridi Sai Nagar, Tarnaka, Secunderabad, Hyderabad, Telangana - 500017'}</div>
      <div class="party-info"><strong>Phone:</strong> ${invoiceDetails.phone || '8500650479'} | <strong>Email:</strong> ${invoiceDetails.email || 'supportextradiesel@gmail.com'}</div>
    </div>
    <div class="party-col">
      <div class="party-lbl">Billed & Delivered To</div>
      <div class="party-name">${customerName}</div>
      <div class="party-info"><strong>Phone:</strong> ${customerPhone}</div>
      <div class="party-info"><strong>Email:</strong> ${customerEmail}</div>
      <div class="party-info"><strong>Site:</strong> ${order.address}</div>
    </div>
  </div>

  <table class="items-table">
    <thead>
      <tr>
        <th>#</th>
        <th>Description of Goods / Services</th>
        <th>HSN / SAC</th>
        <th class="num">Qty</th>
        <th class="num">Rate</th>
        <th class="num">Taxable Amt</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>1</td>
        <td>
          <strong>High Speed BS-VI Diesel (HSD)</strong><br>
          <span style="font-size: 11px; color: #64748B;">Automated calibrated bowser digital dispensing</span>
        </td>
        <td>27101951</td>
        <td class="num">${order.liters} Liters</td>
        <td class="num">₹${(Number(order.fuelRate) || 94.50).toFixed(2)}</td>
        <td class="num">₹${fuelTotal.toFixed(2)}</td>
      </tr>
      ${delFee > 0 ? `
      <tr>
        <td>2</td>
        <td><strong>Doorstep Bowser Transport & Fuel Dispensing</strong></td>
        <td>996511</td>
        <td class="num">1 Delivery</td>
        <td class="num">₹${delFee.toFixed(2)}</td>
        <td class="num">₹${delFee.toFixed(2)}</td>
      </tr>` : ''}
    </tbody>
  </table>

  <div class="totals-wrap">
    <div class="totals-box">
      <div class="total-row">
        <span>Subtotal (Taxable Value):</span>
        <span style="font-weight: 700;">₹${(fuelTotal + delFee).toFixed(2)}</span>
      </div>
      ${taxAmt > 0 ? `
      <div class="total-row">
        <span>CGST (2.5%):</span>
        <span>₹${cgst}</span>
      </div>
      <div class="total-row">
        <span>SGST (2.5%):</span>
        <span>₹${sgst}</span>
      </div>` : ''}
      <div class="total-row grand">
        <span>Total Amount Payable:</span>
        <span class="val">₹${grandTotal.toFixed(2)}</span>
      </div>
    </div>
  </div>

  <div class="compliance">
    <strong>Legal Metrology & Quality Declaration:</strong> Fuel dispensed with micro-filtered flow meters certified by the Department of Legal Metrology (Weights & Measures). Density BS-VI verified (820-845 kg/m³).
  </div>

  <div class="footer">
    <div class="footer-note">
      <div><strong>Payment Mode:</strong> ${order.paymentMethod || 'UPI QR Payment'}</div>
      <div style="margin-top: 4px;">This is a computer-generated tax invoice and requires no physical signature.</div>
    </div>
    <div class="sign-stamp">
      <div>For ${(invoiceDetails.companyName || 'EXTRA DIESEL').toUpperCase()}</div>
      <div style="font-size: 11px; color: #64748B; margin-top: 4px;">Authorized Signatory</div>
    </div>
  </div>
</body>
</html>`;

      const { uri } = await Print.printToFileAsync({
        html: htmlContent,
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          UTI: '.pdf',
          mimeType: 'application/pdf',
          dialogTitle: `Download Extra Diesel Invoice #${order.id}`,
        });
      } else {
        Alert.alert('Invoice PDF Generated', `PDF generated successfully.`);
      }
    } catch (err: any) {
      console.warn('PDF download error:', err);
      const invoiceUrl = `${baseUrl}/api/invoice/${order.id}/html?download=1`;
      Linking.openURL(invoiceUrl).catch(() => {
        Alert.alert('Notice', 'Could not open invoice.');
      });
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        isDesktop && { maxWidth: 1000, width: '100%', alignSelf: 'center', paddingVertical: 24 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Mode Sub-banner */}
      <View style={styles.pageBanner}>
        <View style={styles.bannerLeft}>
          <Ionicons
            name={isInvoiceMode ? 'receipt' : 'cube'}
            size={22}
            color={COLORS.primary}
          />
          <View style={{ flex: 1, paddingRight: 4 }}>
            <Text style={styles.bannerTitle}>
              {isInvoiceMode ? 'Tax Invoices & GST Receipts' : 'Fuel Order History'}
            </Text>
            <Text style={styles.bannerSub} numberOfLines={2}>
              {isInvoiceMode
                ? 'Download digitally signed 100% compliant GST bills'
                : 'Track ongoing bowsers & view fueling history'}
            </Text>
          </View>
        </View>
      </View>

      {/* Horizontal Scrollable Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabScroll}
        contentContainerStyle={styles.tabContainer}
      >
        {(isInvoiceMode
          ? (['all', 'pending', 'delivered'] as const)
          : (['all', 'pending', 'delivered', 'subscribed', 'cancelled'] as const)
        ).map((t) => (
          <TouchableOpacity
            key={t}
            style={[styles.tabButton, tab === t && styles.tabButtonActive]}
            onPress={() => setTab(t)}
            activeOpacity={0.75}
          >
            <Text style={[styles.tabButtonText, tab === t && styles.tabButtonTextActive]}>
              {t.toUpperCase()}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Loading Indicator */}
      {isLoading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading {isInvoiceMode ? 'invoices' : 'orders'}...</Text>
        </View>
      ) : tab === 'subscribed' && !isInvoiceMode ? (
        !userSubscription ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="repeat-outline" size={42} color="#94A3B8" />
            </View>
            <Text style={styles.emptyTitle}>No Active Subscription</Text>
            <Text style={styles.emptySubtitle}>
              Schedule automated recurring diesel deliveries for your generators, machinery, or fleet.
            </Text>
            <TouchableOpacity
              style={styles.orderNowBtn}
              onPress={() => onNavigate('subscription')}
              activeOpacity={0.85}
            >
              <Ionicons name="add-circle-outline" size={17} color={COLORS.white} />
              <Text style={styles.orderNowBtnText}>Setup Subscription</Text>
            </TouchableOpacity>
          </View>
        ) : (() => {
          const isPaused = userSubscription.status === 'paused';
          const scheduleItems = getUpcomingScheduleDates(userSubscription.days, userSubscription.frequency, 5);
          const hasToday = scheduleItems.some((i) => i.isToday);
          return (
            <View style={styles.subTabCard}>
              <View style={styles.subTabHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                  <View style={styles.subTabIcon}>
                    <Ionicons name="repeat" size={18} color={COLORS.white} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.subTabHeading} numberOfLines={1}>Subscribed Deliveries</Text>
                    <Text style={styles.subTabSite} numberOfLines={1}>{userSubscription.siteName}</Text>
                  </View>
                </View>
                <View style={[styles.subTabBadge, isPaused && { backgroundColor: '#FEE2E2' }]}>
                  <Text style={[styles.subTabBadgeText, isPaused && { color: '#DC2626' }]}>
                    {isPaused ? 'PAUSED' : hasToday ? 'DELIVERY TODAY' : 'ACTIVE'}
                  </Text>
                </View>
              </View>

              <View style={styles.subTabMetaRow}>
                <Text style={styles.subTabMetaText}>
                  {userSubscription.liters} L • {userSubscription.frequency.toUpperCase()} • {Array.isArray(userSubscription.days) ? userSubscription.days.join(', ') : ''}
                </Text>
                <Text style={styles.subTabSlotText}>
                  Slot: {userSubscription.deliverySlot || '08:00 AM - 12:00 PM'}
                </Text>
              </View>

              {!isPaused && scheduleItems.length > 0 && (
                <View style={styles.subScheduleList}>
                  <Text style={styles.subScheduleTitle}>Today & Upcoming Deliveries</Text>
                  {scheduleItems.map((item) => (
                    <View
                      key={item.key}
                      style={[styles.subScheduleRow, item.isToday && styles.subScheduleRowToday]}
                    >
                      <View style={[styles.subScheduleTag, item.isToday ? styles.subScheduleTagToday : styles.subScheduleTagUpcoming]}>
                        <Text style={[styles.subScheduleTagText, { color: item.isToday ? '#B91C1C' : '#1D4ED8' }]}>
                          {item.tag}
                        </Text>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.subScheduleDate} numberOfLines={1}>{item.dateLabel}</Text>
                        <Text style={styles.subScheduleSub} numberOfLines={1}>
                          {userSubscription.liters} L Diesel • {userSubscription.deliverySlot || '08:00 AM - 12:00 PM'}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.invoiceOutlineBtn}
                  onPress={() => onNavigate('subscription')}
                  activeOpacity={0.8}
                >
                  <Ionicons name="settings-outline" size={15} color="#0F172A" />
                  <Text style={styles.invoiceOutlineBtnText}>Manage Plan</Text>
                </TouchableOpacity>
                {!isPaused && hasToday && (
                  <TouchableOpacity
                    style={styles.trackBtn}
                    onPress={() => onNavigate('track')}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="navigate" size={15} color={COLORS.white} />
                    <Text style={styles.trackBtnText}>Track Today's Refill</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })()
      ) : filteredOrders.length === 0 ? (
        /* Empty State */
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Ionicons
              name={isInvoiceMode ? 'document-text-outline' : 'receipt-outline'}
              size={42}
              color="#94A3B8"
            />
          </View>
          <Text style={styles.emptyTitle}>
            {isInvoiceMode ? 'No Invoices Found' : 'No Orders Found'}
          </Text>
          <Text style={styles.emptySubtitle}>
            {tab === 'all'
              ? 'You have not placed any fuel orders yet. Order high-speed diesel delivered directly to your site!'
              : `No ${tab} orders at this moment.`}
          </Text>
          <TouchableOpacity
            style={styles.orderNowBtn}
            onPress={() => onNavigate('order')}
            activeOpacity={0.85}
          >
            <Ionicons name="funnel" size={17} color={COLORS.white} />
            <Text style={styles.orderNowBtnText}>Order Diesel Now</Text>
          </TouchableOpacity>
        </View>
      ) : (
        /* Orders & Invoices List */
        filteredOrders.map((order) => {
          const isDelivered = order.status === 'delivered';
          const isCancelled = order.status === 'cancelled';
          const badge = getStatusBadge(order.status);

          return (
            <View
              key={order.id}
              style={[
                styles.orderCard,
                isCancelled && { borderColor: '#FECACA', backgroundColor: '#FFFBFB' },
              ]}
            >
              {/* Header: ID + Non-Overflowing Status Badge */}
              <View style={styles.orderCardHeader}>
                <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                  <Text style={styles.orderIdText} numberOfLines={1}>#{order.id}</Text>
                  <Text style={styles.orderDateText} numberOfLines={1}>{order.date}</Text>
                </View>

                {/* Status Badge: Constrained so it never overlaps or cuts off */}
                <View
                  style={[
                    styles.statusBadge,
                    { backgroundColor: badge.bg, borderColor: badge.border },
                  ]}
                >
                  <Text
                    style={[styles.statusBadgeText, { color: badge.text }]}
                    numberOfLines={1}
                  >
                    {badge.label}
                  </Text>
                </View>
              </View>

              <View style={styles.divider} />

              {/* Volume & Price */}
              <View style={styles.detailsRow}>
                <View>
                  <Text style={styles.detailLabel}>Fuel Volume</Text>
                  <Text style={styles.detailValue}>{order.liters} Liters (BS-VI)</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.detailLabel}>Total Paid (Incl. GST)</Text>
                  <Text style={styles.totalValue}>₹{Number(order.total).toFixed(2)}</Text>
                </View>
              </View>

              {/* Delivery Address */}
              <View style={styles.addressRow}>
                <Ionicons name="location-outline" size={14} color={COLORS.muted} style={{ marginTop: 2 }} />
                <Text style={styles.addressText} numberOfLines={2}>
                  {order.address}
                </Text>
              </View>

              {/* Cancellation Reason Banner (when cancelled by Admin) */}
              {isCancelled && (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    gap: 8,
                    backgroundColor: '#FEF2F2',
                    borderWidth: 1,
                    borderColor: '#FECACA',
                    borderRadius: 10,
                    padding: 10,
                    marginBottom: 12,
                  }}
                >
                  <Ionicons name="close-circle" size={16} color="#DC2626" style={{ marginTop: 1 }} />
                  <Text style={{ flex: 1, fontSize: 12, color: '#991B1B', fontWeight: '600', lineHeight: 17 }}>
                    {(order as any).cancellationReason ||
                      (order as any).statusText ||
                      'Order Cancelled by Admin (Payment verification failed)'}
                  </Text>
                </View>
              )}

              {/* Action Buttons: Track Bowser & Download Invoice */}
              <View style={styles.actionRow}>
                {isCancelled ? (
                  <View
                    style={[
                      styles.deliveredPill,
                      { backgroundColor: '#FEE2E2', borderColor: '#FECACA' },
                    ]}
                  >
                    <Ionicons name="close-circle" size={14} color="#DC2626" />
                    <Text style={[styles.deliveredPillText, { color: '#DC2626' }]}>
                      Order Cancelled
                    </Text>
                  </View>
                ) : isInvoiceMode ? (
                  <TouchableOpacity
                    style={styles.downloadInvoiceBtn}
                    onPress={() => handleDownloadPdf(order)}
                    activeOpacity={0.85}
                    disabled={isDownloading}
                  >
                    <Ionicons name="download-outline" size={16} color={COLORS.white} />
                    <Text style={styles.downloadInvoiceBtnText}>
                      {isDownloading ? 'Generating PDF...' : 'Download Tax Invoice (PDF)'}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  /* Orders Mode: Track Bowser + View Invoice side by side */
                  <>
                    <TouchableOpacity
                      style={styles.invoiceOutlineBtn}
                      onPress={() => setSelectedInvoice(order)}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="document-text-outline" size={15} color="#0F172A" />
                      <Text style={styles.invoiceOutlineBtnText}>Invoice</Text>
                    </TouchableOpacity>

                    {!isDelivered ? (
                      <TouchableOpacity
                        style={styles.trackBtn}
                        onPress={() => {
                          onSelectOrder(order.id);
                          onNavigate('track');
                        }}
                        activeOpacity={0.85}
                      >
                        <Ionicons name="navigate" size={15} color={COLORS.white} />
                        <Text style={styles.trackBtnText}>Track Bowser</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.deliveredPill}>
                        <Ionicons name="checkmark-done" size={14} color="#059669" />
                        <Text style={styles.deliveredPillText}>Delivered</Text>
                      </View>
                    )}
                  </>
                )}
              </View>
            </View>
          );
        })
      )}

      {/* Interactive Invoice Modal (For instant in-app view / print) */}
      {selectedInvoice && (
        <Modal
          visible={!!selectedInvoice}
          animationType="slide"
          transparent={true}
          onRequestClose={() => setSelectedInvoice(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.invoiceModalCard}>
              {/* Modal Top Bar */}
              <View style={styles.modalHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Image
                    source={require('../../assets/images/logo.png')}
                    style={{ width: 28, height: 28, resizeMode: 'contain' }}
                  />
                  <Text style={styles.modalHeaderTitle}>TAX INVOICE</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setSelectedInvoice(null)}
                  style={styles.modalCloseBtn}
                >
                  <Ionicons name="close" size={20} color="#0F172A" />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={{ maxHeight: height * 0.72 }}
                contentContainerStyle={{ padding: 18, paddingBottom: 28 }}
                showsVerticalScrollIndicator={true}
              >
                {/* Brand Strip with Official Logo */}
                <View style={styles.invoiceBrandStrip}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Image
                      source={require('../../assets/images/logo.png')}
                      style={{ width: 44, height: 44, resizeMode: 'contain' }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.invoiceBrandName}>{(invoiceDetails.companyName || 'EXTRA DIESEL').toUpperCase()}</Text>
                      <Text style={styles.invoiceBrandSub}>{invoiceDetails.companyName || 'Extra Diesel'} • GSTIN: {invoiceDetails.gstin || '36BHVPT9173J1Z6'}</Text>
                      <Text style={{ fontSize: 10.5, color: '#64748B', marginTop: 2 }}>{invoiceDetails.phone} • {invoiceDetails.email}</Text>
                      <View style={styles.invoiceCertBadge}>
                        <Text style={styles.invoiceCert}>✓ Legal Metrology Verified</Text>
                      </View>
                    </View>
                  </View>
                </View>

                {/* Metadata Box - Stacked cleanly so it never cuts off or overflows */}
                <View style={styles.metaBox}>
                  <View style={styles.metaLine}>
                    <Text style={styles.metaLabel}>Invoice No:</Text>
                    <Text style={styles.metaVal}>#INV-{selectedInvoice.id}</Text>
                  </View>
                  <View style={[styles.metaLine, { marginTop: 6 }]}>
                    <Text style={styles.metaLabel}>Date & Slot:</Text>
                    <Text style={styles.metaDateVal}>{selectedInvoice.date}</Text>
                  </View>
                </View>

                {/* Customer Details */}
                <View style={styles.consigneeCard}>
                  <Text style={styles.consigneeTitle}>Billed & Delivered To:</Text>
                  <Text style={styles.consigneeName}>{selectedInvoice.name || currentUser?.name || 'Customer'}</Text>
                  <Text style={styles.consigneeText}>Phone: {selectedInvoice.phone || currentUser?.phone || '+91 9989551305'}</Text>
                  <Text style={styles.consigneeText}>Site: {selectedInvoice.address}</Text>
                </View>

                {/* Table */}
                <View style={styles.invoiceTable}>
                  <View style={styles.tableHead}>
                    <Text style={[styles.thText, { flex: 2 }]}>Description</Text>
                    <Text style={[styles.thText, { flex: 1, textAlign: 'center' }]}>Qty</Text>
                    <Text style={[styles.thText, { flex: 1, textAlign: 'right' }]}>Total</Text>
                  </View>
                  <View style={styles.tableRow}>
                    <View style={{ flex: 2 }}>
                      <Text style={styles.itemTitle}>BS-VI High Speed Diesel</Text>
                      <Text style={styles.itemSub}>HSN: 27101951 • Calibrated Bowser</Text>
                    </View>
                    <Text style={[styles.itemText, { flex: 1, textAlign: 'center' }]}>
                      {selectedInvoice.liters}L
                    </Text>
                    <Text style={[styles.itemText, { flex: 1, textAlign: 'right', fontWeight: '700' }]}>
                      ₹{((Number(selectedInvoice.liters) || 200) * (Number(selectedInvoice.fuelRate) || 94.50)).toFixed(2)}
                    </Text>
                  </View>
                  {Number(selectedInvoice.deliveryFee) > 0 ? (
                    <View style={styles.tableRow}>
                      <View style={{ flex: 2 }}>
                        <Text style={styles.itemTitle}>Doorstep Delivery Fee</Text>
                        <Text style={styles.itemSub}>SAC: 996511 • Bowser Transport</Text>
                      </View>
                      <Text style={[styles.itemText, { flex: 1, textAlign: 'center' }]}>
                        1 Trip
                      </Text>
                      <Text style={[styles.itemText, { flex: 1, textAlign: 'right', fontWeight: '700' }]}>
                        ₹{Number(selectedInvoice.deliveryFee).toFixed(2)}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Grand Total */}
                <View style={styles.totalBox}>
                  <View style={styles.totalLine}>
                    <Text style={styles.totalLineLabel}>Taxable Amount:</Text>
                    <Text style={styles.totalLineVal}>
                      ₹{(
                        (Number(selectedInvoice.liters) || 200) * (Number(selectedInvoice.fuelRate) || 94.50) +
                        (Number(selectedInvoice.deliveryFee) || 0)
                      ).toFixed(2)}
                    </Text>
                  </View>
                  {Number(selectedInvoice.tax) > 0 ? (
                    <View style={styles.totalLine}>
                      <Text style={styles.totalLineLabel}>GST (5%):</Text>
                      <Text style={styles.totalLineVal}>₹{Number(selectedInvoice.tax).toFixed(2)}</Text>
                    </View>
                  ) : null}
                  <View style={[styles.totalLine, { borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 8, marginTop: 4 }]}>
                    <Text style={[styles.totalLineLabel, { fontWeight: '900', color: '#0F172A', fontSize: 14 }]}>
                      Grand Total Paid:
                    </Text>
                    <Text style={[styles.totalLineVal, { fontWeight: '900', color: '#DC2626', fontSize: 16 }]}>
                      ₹{Number(selectedInvoice.total).toFixed(2)}
                    </Text>
                  </View>
                </View>

                {/* Paid Stamp */}
                <View style={styles.paidStamp}>
                  <Ionicons name="checkmark-circle" size={16} color="#059669" />
                  <Text style={styles.paidStampText}>
                    {selectedInvoice.paymentStatus === 'paid' ? 'PAYMENT VERIFIED • UPI QR' : (selectedInvoice.paymentMethod || 'UPI QR / COD')}
                  </Text>
                </View>
              </ScrollView>

              {/* Modal Footer */}
              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.modalPrintBtn}
                  onPress={() => handleDownloadPdf(selectedInvoice)}
                  activeOpacity={0.85}
                  disabled={isDownloading}
                >
                  {isDownloading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="download-outline" size={17} color="#FFFFFF" />
                      <Text style={styles.modalPrintBtnText}>Download PDF</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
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
  pageBanner: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  bannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bannerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  bannerSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  tabScroll: {
    flexGrow: 0,
    marginBottom: 14,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    minWidth: '100%',
    gap: 4,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  tabButtonActive: {
    backgroundColor: COLORS.primary,
  },
  tabButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  tabButtonTextActive: {
    color: COLORS.white,
  },
  loadingWrap: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 8,
  },
  emptyContainer: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 30,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 10,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.dark,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
  },
  orderNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  orderNowBtnText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  orderCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  orderCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 10,
  },
  orderIdText: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
    marginBottom: 2,
  },
  orderDateText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    flexShrink: 0,
    alignSelf: 'flex-start',
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginBottom: 12,
  },
  detailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  detailLabel: {
    fontSize: 11.5,
    color: '#64748B',
    marginBottom: 2,
  },
  detailValue: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.dark,
  },
  totalValue: {
    fontSize: 15,
    fontWeight: '900',
    color: '#DC2626',
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
  },
  addressText: {
    fontSize: 12,
    color: '#475569',
    flex: 1,
    lineHeight: 16,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
  },
  trackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  trackBtnText: {
    color: COLORS.white,
    fontSize: 12.5,
    fontWeight: '800',
  },
  invoiceOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  invoiceOutlineBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  downloadInvoiceBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#DC2626',
    paddingVertical: 11,
    borderRadius: 10,
  },
  downloadInvoiceBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  deliveredPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  deliveredPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#059669',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  invoiceModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalHeaderTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: 0.5,
  },
  modalCloseBtn: {
    padding: 6,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  modalBody: {
    padding: 18,
  },
  invoiceBrandStrip: {
    backgroundColor: '#FEF2F2',
    borderLeftWidth: 4,
    borderLeftColor: '#DC2626',
    borderRadius: 8,
    padding: 12,
    marginBottom: 14,
  },
  invoiceBrandName: {
    fontSize: 16,
    fontWeight: '900',
    color: '#DC2626',
  },
  invoiceBrandSub: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#475569',
    marginTop: 2,
  },
  invoiceCertBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 5,
  },
  invoiceCert: {
    fontSize: 10.5,
    color: '#059669',
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  metaBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  metaLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaLabel: {
    fontSize: 11,
    color: '#64748B',
  },
  metaVal: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 1,
  },
  metaDateVal: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  consigneeCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  consigneeTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#94A3B8',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  consigneeName: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  consigneeText: {
    fontSize: 11.5,
    color: '#475569',
    marginTop: 2,
  },
  invoiceTable: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    overflow: 'hidden',
    marginBottom: 14,
  },
  tableHead: {
    flexDirection: 'row',
    backgroundColor: '#0F172A',
    padding: 10,
  },
  thText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    backgroundColor: '#FFFFFF',
  },
  itemTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  itemSub: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 1,
  },
  itemText: {
    fontSize: 12,
    color: '#334155',
  },
  totalBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  totalLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  totalLineLabel: {
    fontSize: 12,
    color: '#475569',
  },
  totalLineVal: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  paidStamp: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#DCFCE7',
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#86EFAC',
    marginBottom: 8,
  },
  paidStampText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#15803D',
  },
  modalFooter: {
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  modalPrintBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#DC2626',
    paddingVertical: 12,
    borderRadius: 11,
  },
  modalPrintBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  subTabCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 15,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
  },
  subTabHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  subTabIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  subTabHeading: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  subTabSite: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  subTabBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    flexShrink: 0,
  },
  subTabBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#15803D',
  },
  subTabMetaRow: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  subTabMetaText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  subTabSlotText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 2,
  },
  subScheduleList: {
    gap: 8,
    marginBottom: 14,
  },
  subScheduleTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  subScheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  subScheduleRowToday: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  subScheduleTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    flexShrink: 0,
  },
  subScheduleTagToday: {
    backgroundColor: '#FEE2E2',
  },
  subScheduleTagUpcoming: {
    backgroundColor: '#DBEAFE',
  },
  subScheduleTagText: {
    fontSize: 10,
    fontWeight: '900',
  },
  subScheduleDate: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  subScheduleSub: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
});
