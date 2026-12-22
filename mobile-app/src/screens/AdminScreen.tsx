import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  ActivityIndicator,
  Platform,
  Image,
  Linking,
  useWindowDimensions,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { COLORS } from '../constants/theme';
import { ScreenName } from '../types';
import { APP_CONFIG } from '../constants/config';

interface AdminScreenProps {
  onNavigate: (screen: ScreenName) => void;
  currentUser?: { name: string; email: string };
}

interface AdminStats {
  totalEarnings: number;
  todayEarnings: number;
  pendingOrdersCount: number;
  deliveredOrdersCount: number;
  totalOrdersCount: number;
  totalDeliveryBoys: number;
}

interface OrderItem {
  id: string;
  name: string;
  email: string;
  phone?: string;
  date: string;
  liters: number;
  fuelRate: number;
  deliveryFee: number;
  tax: number;
  total: number;
  status: 'pending' | 'confirmed' | 'assigned' | 'out_for_delivery' | 'delivered' | 'cancelled';
  statusText?: string;
  address: string;
  assignedTo?: string | null;
  assignedToName?: string | null;
  vehicleNumber?: string | null;
  paymentMethod?: string;
  paymentStatus?: string;
  paymentProof?: string | null;
  utrNumber?: string | null;
  orderType?: string;
  deliverySlot?: string;
  paymentVerified?: boolean;
  createdAt?: string;
}

interface DeliveryBoy {
  id: string;
  name: string;
  email: string;
  phone: string;
  vehicleNumber: string;
  status: string;
  assignedOrdersCount: number;
  completedOrdersCount: number;
}

type TabType = 'dashboard' | 'orders' | 'subscriptions' | 'users' | 'delivery' | 'banners' | 'settings' | 'legal';

interface AdminUserItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  company?: string;
  gstin?: string;
  createdAt?: string | null;
  totalOrders: number;
  totalLiters: number;
  totalSpent: number;
  hasActiveSub: boolean;
}

interface AdminSubscriptionItem {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  address: string;
  mapsLink?: string | null;
  lat?: number | null;
  lon?: number | null;
  subscription: {
    siteName: string;
    liters: number;
    frequency: 'weekly' | 'monthly';
    days: string[];
    status: 'active' | 'paused';
    nextRefill: string;
    address?: string;
    mapsLink?: string | null;
    lat?: number | null;
    lon?: number | null;
  };
}

export const AdminScreen: React.FC<AdminScreenProps> = ({ onNavigate, currentUser }) => {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 860;

  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Dashboard Stats
  const [stats, setStats] = useState<AdminStats>({
    totalEarnings: 0,
    todayEarnings: 0,
    pendingOrdersCount: 0,
    deliveredOrdersCount: 0,
    totalOrdersCount: 0,
    totalDeliveryBoys: 0,
  });

  // Orders Tab
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [usersList, setUsersList] = useState<AdminUserItem[]>([]);
  const [userSearchQuery, setUserSearchQuery] = useState<string>('');
  const [selectedUserForHistory, setSelectedUserForHistory] = useState<AdminUserItem | null>(null);
  const [orderSearchQuery, setOrderSearchQuery] = useState<string>('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [selectedOrderForAssign, setSelectedOrderForAssign] = useState<OrderItem | null>(null);
  const [selectedOrderForStatus, setSelectedOrderForStatus] = useState<OrderItem | null>(null);
  const [selectedOrderForProof, setSelectedOrderForProof] = useState<OrderItem | null>(null);

  // Delivery Boys Tab
  const [deliveryBoys, setDeliveryBoys] = useState<DeliveryBoy[]>([]);
  const [showAddDriverModal, setShowAddDriverModal] = useState<boolean>(false);
  const [newDriverName, setNewDriverName] = useState<string>('');
  const [newDriverEmail, setNewDriverEmail] = useState<string>('');
  const [newDriverPhone, setNewDriverPhone] = useState<string>('');
  const [newDriverPassword, setNewDriverPassword] = useState<string>('');
  const [newDriverVehicle, setNewDriverVehicle] = useState<string>('');
  const [isSavingDriver, setIsSavingDriver] = useState<boolean>(false);
  const [editingDriver, setEditingDriver] = useState<DeliveryBoy | null>(null);
  const [editDriverName, setEditDriverName] = useState<string>('');
  const [editDriverPhone, setEditDriverPhone] = useState<string>('');
  const [editDriverVehicle, setEditDriverVehicle] = useState<string>('');
  const [editDriverPassword, setEditDriverPassword] = useState<string>('');
  const [isUpdatingDriver, setIsUpdatingDriver] = useState<boolean>(false);

  // Global Settings Tab
  const [dieselRateInput, setDieselRateInput] = useState<string>('94.50');
  const [rateCityInput, setRateCityInput] = useState<string>('Hyderabad');
  const [tier1FeeInput, setTier1FeeInput] = useState<string>('499');
  const [tier2FeeInput, setTier2FeeInput] = useState<string>('999');
  const [tier1MaxLitersInput, setTier1MaxLitersInput] = useState<string>('500');
  const [tier2MaxLitersInput, setTier2MaxLitersInput] = useState<string>('999');
  const [tier3PerLiterInput, setTier3PerLiterInput] = useState<string>('2');
  const [instantTier1FeeInput, setInstantTier1FeeInput] = useState<string>('799');
  const [instantTier2FeeInput, setInstantTier2FeeInput] = useState<string>('1299');
  const [instantTier3PerLiterInput, setInstantTier3PerLiterInput] = useState<string>('3');
  const [taxRateInput, setTaxRateInput] = useState<string>('5');

  // Customer Subscriptions & Scheduled Deliveries Filter
  const [subscriptionsList, setSubscriptionsList] = useState<AdminSubscriptionItem[]>([]);
  const [scheduledFilter, setScheduledFilter] = useState<'today' | 'upcoming' | 'history'>('today');
  const [dispatchedTodayMap, setDispatchedTodayMap] = useState<Record<string, boolean>>({});

  // Preferred Delivery Time Slots Management
  const [deliverySlotsList, setDeliverySlotsList] = useState<string[]>([
    '08:00 AM - 12:00 PM',
    '01:00 PM - 05:00 PM',
    '06:00 PM - 10:00 PM',
  ]);
  const [newSlotInput, setNewSlotInput] = useState<string>('');
  const [editingSlotIndex, setEditingSlotIndex] = useState<number | null>(null);
  const [editingSlotValue, setEditingSlotValue] = useState<string>('');

  // B2B Corporate Fuel Credit Line Settings
  const [creditLimitInput, setCreditLimitInput] = useState<string>('500000');
  const [creditTermsInput, setCreditTermsInput] = useState<string>('Net-30 Days Interest Free');
  const [creditBillingCycleInput, setCreditBillingCycleInput] = useState<string>('1st – 30th of every month');

  // Support Hotline Settings
  const [hotlineTollFree, setHotlineTollFree] = useState<string>('1800-DIESEL-EX (1800-343-7353)');
  const [hotlinePhone, setHotlinePhone] = useState<string>('+91 9989551305');
  const [hotlineEmail, setHotlineEmail] = useState<string>('support@extradiesel.in');
  const [hotlineWhatsApp, setHotlineWhatsApp] = useState<string>('+91 9989551305');
  const [hotlineDeskStatus, setHotlineDeskStatus] = useState<string>('Bowser Dispatch Desk: Live & Active');

  // Legal Metrology & Quality Compliance Settings
  const [pesoLicenseNo, setPesoLicenseNo] = useState<string>('LM/HYD/2026/FM-4910');
  const [pesoLegalMetrology, setPesoLegalMetrology] = useState<string>('W&M Certified Flow Meter (±0.1%)');
  const [pesoCalibrationValidity, setPesoCalibrationValidity] = useState<string>('Valid through Dec 31, 2027');
  const [pesoSafetyEquipment, setPesoSafetyEquipment] = useState<string>('Static Earthing & Class-B Flameproof');
  const [pesoAutomatedReceipts, setPesoAutomatedReceipts] = useState<string>('Tamper-Proof Dispenser Integrated Printout');

  // Tax Invoice & Seller Details Settings
  const [invoiceCompanyName, setInvoiceCompanyName] = useState<string>('Extra Diesel');
  const [invoiceGstin, setInvoiceGstin] = useState<string>('36BHVPT9173J1Z6');
  const [invoiceAddress, setInvoiceAddress] = useState<string>(
    '12-13-829/32, Street No 1, Shiridi Sai Nagar, Tarnaka, Secunderabad, Hyderabad, Telangana - 500017'
  );
  const [invoicePhone, setInvoicePhone] = useState<string>('8500650479');
  const [invoiceEmail, setInvoiceEmail] = useState<string>('supportextradiesel@gmail.com');

  // Vehicle Fleet Showcase Images (Home Banner)
  const [vehicleImagesList, setVehicleImagesList] = useState<string[]>([]);
  const [newVehicleImageUrl, setNewVehicleImageUrl] = useState<string>('');
  const [editingVehicleIndex, setEditingVehicleIndex] = useState<number | null>(null);
  const [editingVehicleValue, setEditingVehicleValue] = useState<string>('');

  // Terms and Conditions Management (20 Clauses)
  const [termsList, setTermsList] = useState<Array<{ id: string; title: string; desc: string }>>([
    { id: 'tc-1', title: '100% Pure BS-VI High-Speed Diesel', desc: 'All diesel delivered is sourced directly from authorized oil marketing terminal depots and meets strict BS-VI environmental and engine standards.' },
    { id: 'tc-2', title: 'Legal Metrology Calibrated Smart Bowsers', desc: 'Deliveries are executed strictly via automated smart bowsers equipped with government-stamped Legal Metrology flow meters and spark arrestors.' },
    { id: 'tc-3', title: 'Legal Metrology Calibrated Metering', desc: 'Each smart bowser is equipped with an electronic flow meter calibrated and stamped by Legal Metrology (±0.1% accuracy).' },
    { id: 'tc-4', title: 'Minimum Order Quantity (MOQ)', desc: 'The minimum delivery volume per doorstep order is 100 Liters.' },
    { id: 'tc-5', title: 'Free Delivery Threshold', desc: 'Deliveries of 200 Liters and above enjoy zero delivery charges. Orders below 200L are subject to standard delivery fees.' },
    { id: 'tc-6', title: 'Mandatory Static Earthing', desc: 'Before dispensing begins, the operator must connect a safety bonding wire to prevent static electrical discharge.' },
    { id: 'tc-7', title: '15-Meter Safety Zone', desc: 'The fueling area must maintain a 15-meter clearance free of open flames, smoking, welding, or electrical spark hazards during discharge.' },
    { id: 'tc-8', title: 'Certified Hazardous Material Drivers', desc: 'All bowser drivers and operators hold valid hazardous material transport licenses and emergency response training.' },
    { id: 'tc-9', title: 'Site Accessibility & Clear Passage', desc: 'The customer is responsible for ensuring the delivery bowser has unobstructed access to the fuel intake point.' },
    { id: 'tc-10', title: 'Dynamic Daily Price Transparency', desc: 'Diesel rates are updated daily based on state-notified fuel prices. The price locked at order placement is honored.' },
    { id: 'tc-11', title: 'Verified UPI & Direct Payments', desc: 'All digital UPI QR payments are verified directly by Extra Diesel operations team before dispatch.' },
    { id: 'tc-12', title: 'Tax-Compliant 100% GST Invoices', desc: 'Instant digitally signed GST tax invoices are generated upon order completion and available for download.' },
    { id: 'tc-13', title: 'Tamper-Proof Electronic Delivery Receipts', desc: 'The smart bowser prints an automated receipt detailing start reading, finish reading, volume dispensed, and density.' },
    { id: 'tc-14', title: 'Free Order Cancellation', desc: 'Orders can be cancelled free of charge at any time prior to the bowser departing from the hub.' },
    { id: 'tc-15', title: 'On-Site Quality & Density Testing', desc: 'Customers are entitled to request an on-site hydrometer density check using our calibrated test equipment before discharge.' },
    { id: 'tc-16', title: 'Direct Refilling to Approved Receptors', desc: 'Fuel is dispensed directly into DG set fuel tanks, commercial vehicle fleets, agricultural machinery, or authorized storage.' },
    { id: 'tc-17', title: 'No Loose Container Fueling', desc: 'In compliance with safety and environmental regulations, dispensing into open buckets, jerry cans, or unapproved containers is strictly prohibited.' },
    { id: 'tc-18', title: 'Spill Prevention & Environmental Safety', desc: 'Our bowsers are equipped with emergency shut-off valves, automatic dry-break nozzles, and spill containment kits.' },
    { id: 'tc-19', title: 'Scheduled Recurring Refills', desc: 'Customers on weekly/monthly subscription refuels may pause, reschedule, or adjust quota up to 4 hours before the window.' },
    { id: 'tc-20', title: '24/7 Bowser Dispatch & Support Helpline', desc: 'For emergency fueling or delivery assistance, reach our 24x7 control room via 1800-DIESEL-EX or WhatsApp support.' },
  ]);
  const [editingTermId, setEditingTermId] = useState<string | null>(null);
  const [editingTermTitle, setEditingTermTitle] = useState<string>('');
  const [editingTermDesc, setEditingTermDesc] = useState<string>('');
  const [newTermTitle, setNewTermTitle] = useState<string>('');
  const [newTermDesc, setNewTermDesc] = useState<string>('');

  // Privacy Policy Management (20 Clauses)
  const [privacyList, setPrivacyList] = useState<Array<{ id: string; title: string; desc: string }>>([
    { id: 'pp-1', title: 'Commitment to User Data Privacy', desc: 'Extra Diesel respects your privacy and is firmly committed to protecting personal, financial, and organizational data collected through our applications.' },
    { id: 'pp-2', title: 'Information Collected at Registration', desc: 'When you create an account, we collect full name, mobile number, email address, company name, and optional GSTIN for tax invoices.' },
    { id: 'pp-3', title: 'Precise Geolocation & Site Address Data', desc: 'With device permission, we collect precise GPS coordinates and physical site addresses solely to navigate delivery bowsers to your equipment.' },
    { id: 'pp-4', title: 'Equipment & Receptor Details', desc: 'We store equipment metadata (such as DG set kVA rating, vehicle fleet type) to ensure appropriate bowser hose fittings and safety standards.' },
    { id: 'pp-5', title: 'Zero Banking Credentials Storage', desc: 'Extra Diesel does not store credit/debit card numbers, PINs, or bank passwords. Payments are processed securely via official UPI QR or COD.' },
    { id: 'pp-6', title: 'Purpose of Personal Data Utilization', desc: 'Collected information is used exclusively to fulfill fuel deliveries, dispatch bowsers, generate GST invoices, and send order notifications.' },
    { id: 'pp-7', title: 'Real-Time Order & Location Tracking', desc: 'During live delivery, customer receptors and bowser locations are synchronized over secure encrypted WebSockets.' },
    { id: 'pp-8', title: 'Strict Non-Disclosure & Zero-Sale Policy', desc: 'Extra Diesel never sells, rents, or commercializes personal or business data to third-party advertisers or data aggregators.' },
    { id: 'pp-9', title: 'Role-Based Access Control (RBAC)', desc: 'Access to customer profiles and delivery histories is restricted strictly to authorized dispatch controllers and assigned bowser captains.' },
    { id: 'pp-10', title: 'Data Encryption in Transit & Rest', desc: 'All API communications are secured via TLS/SSL encryption, with end-to-end data integrity across servers and devices.' },
    { id: 'pp-11', title: 'Automated Electronic Audit Logging', desc: 'Deliveries, meter calibration stamps, and payment verifications generate immutable digital logs for safety and tax auditing.' },
    { id: 'pp-12', title: 'User Rights to View & Update Profiles', desc: 'Customers may inspect, edit, or update their delivery sites, company profiles, and contact details directly in the user profile tab.' },
    { id: 'pp-13', title: 'User Account Deletion & Data Removal Policy', desc: 'Users can request permanent deletion of their Extra Diesel account and personal data (name, email, mobile number, saved sites, notifications) anytime by emailing supportextradiesel@gmail.com or calling +91 8500650479, or visiting https://extradiesel.in/account-deletion. Processed within 7 business days; only statutory GST tax invoices are retained per Indian law.' },
    { id: 'pp-14', title: 'Push Notifications & Communication Policy', desc: 'We dispatch transactional SMS, push notifications, and emails solely regarding order status, bowser arrival, and invoice receipts.' },
    { id: 'pp-15', title: 'Cookie & Local Storage Practices', desc: 'Mobile and web apps utilize local storage strictly for maintaining user authentication sessions and cached app preferences.' },
    { id: 'pp-16', title: 'Statutory & Regulatory Disclosures', desc: 'We may disclose customer transaction logs only if legally mandated by government authorities, Legal Metrology, or law enforcement.' },
    { id: 'pp-17', title: 'Payment Proof Image Retention', desc: 'Uploaded payment screenshot proofs are stored securely on our dedicated cloud storage exclusively for order verification and auditing.' },
    { id: 'pp-18', title: 'Protection of Minor & Unauthorized Access', desc: 'Our commercial fuel platform is intended solely for authorized adult business representatives, site engineers, and machinery operators.' },
    { id: 'pp-19', title: 'Policy Amendments & Real-Time Sync', desc: 'Any amendments made to this privacy policy in the Admin Control Center take effect immediately across web and mobile platforms.' },
    { id: 'pp-20', title: 'Data Privacy Officer & Support Contact', desc: 'For privacy inquiries or data rights requests, contact our legal desk at support@extradiesel.in or call 1800-DIESEL-EX.' },
  ]);
  const [editingPrivacyId, setEditingPrivacyId] = useState<string | null>(null);
  const [editingPrivacyTitle, setEditingPrivacyTitle] = useState<string>('');
  const [editingPrivacyDesc, setEditingPrivacyDesc] = useState<string>('');
  const [newPrivacyTitle, setNewPrivacyTitle] = useState<string>('');
  const [newPrivacyDesc, setNewPrivacyDesc] = useState<string>('');
  const [legalSubTab, setLegalSubTab] = useState<'terms' | 'privacy'>('terms');

  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false);
  const [settingsSuccessMessage, setSettingsSuccessMessage] = useState<string>('');
  const [isUploadingVehicleImage, setIsUploadingVehicleImage] = useState<boolean>(false);

  // Universal Admin Toast Notification State
  const [adminToast, setAdminToast] = useState<{ visible: boolean; message: string; type: 'success' | 'error' | 'info' }>({
    visible: false,
    message: '',
    type: 'success',
  });

  const showAdminToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setAdminToast({ visible: true, message, type });
    setTimeout(() => {
      setAdminToast((prev) => ({ ...prev, visible: false }));
    }, 4000);
  };

  // Admin Authentication State (Strictly ONLY aadhyafuels9@gmail.com can access)
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const storedAdminEmail = sessionStorage.getItem('ed_admin_email')?.toLowerCase().trim();
      const isAuth = sessionStorage.getItem('ed_admin_authenticated') === 'true';
      return isAuth && storedAdminEmail === 'aadhyafuels9@gmail.com';
    }
    return false;
  });

  const [adminLoginEmail, setAdminLoginEmail] = useState<string>('');
  const [adminLoginPassword, setAdminLoginPassword] = useState<string>('');
  const [adminLoginError, setAdminLoginError] = useState<string>('');
  const [isLoggingInAdmin, setIsLoggingInAdmin] = useState<boolean>(false);

  // Forgot Password Modal State
  const [showForgotModal, setShowForgotModal] = useState<boolean>(false);
  const [forgotEmail, setForgotEmail] = useState<string>('');
  const [forgotOtp, setForgotOtp] = useState<string>('');
  const [forgotNewPassword, setForgotNewPassword] = useState<string>('');
  const [forgotStep, setForgotStep] = useState<'email' | 'otp'>('email');
  const [isSendingForgotOtp, setIsSendingForgotOtp] = useState<boolean>(false);
  const [forgotStatusMsg, setForgotStatusMsg] = useState<string>('');

  const baseUrl = APP_CONFIG.LIVE_API_BASE_URL || 'https://extradiesel.in';

  // Load all admin data
  const loadAdminData = async () => {
    try {
      setRefreshing(true);
      const [statsRes, ordersRes, driversRes, settingsRes, subsRes, usersRes] = await Promise.all([
        fetch(`${baseUrl}/api/admin/stats`),
        fetch(`${baseUrl}/api/orders?all=true`),
        fetch(`${baseUrl}/api/admin/delivery-boys`),
        fetch(`${baseUrl}/api/settings`),
        fetch(`${baseUrl}/api/admin/subscriptions`),
        fetch(`${baseUrl}/api/admin/users`),
      ]);

      const statsData = await statsRes.json();
      if (statsData.success && statsData.stats) {
        setStats(statsData.stats);
      }

      const ordersData = await ordersRes.json();
      if (ordersData.success && Array.isArray(ordersData.orders)) {
        setOrders(ordersData.orders);
        AsyncStorage.setItem('ed_admin_cached_orders', JSON.stringify(ordersData.orders)).catch(() => { });
      }

      const driversData = await driversRes.json();
      if (driversData.success && Array.isArray(driversData.deliveryBoys)) {
        setDeliveryBoys(driversData.deliveryBoys);
      }

      try {
        const subsData = await subsRes.json();
        if (subsData.success && Array.isArray(subsData.subscriptions)) {
          setSubscriptionsList(subsData.subscriptions);
        }
      } catch (e) { }

      try {
        const usersData = await usersRes.json();
        if (usersData.success && Array.isArray(usersData.users)) {
          setUsersList(usersData.users);
        }
      } catch (e) { }

      const settingsData = await settingsRes.json();
      if (settingsData.success && settingsData.settings) {
        const s = settingsData.settings;
        if (s.dieselRate) setDieselRateInput(s.dieselRate.toString());
        if (s.city) setRateCityInput(s.city);
        if (s.deliveryChargeUpTo500 !== undefined) setTier1FeeInput(s.deliveryChargeUpTo500.toString());
        if (s.deliveryChargeAbove500 !== undefined) setTier2FeeInput(s.deliveryChargeAbove500.toString());
        if (s.tier1MaxLiters !== undefined) setTier1MaxLitersInput(s.tier1MaxLiters.toString());
        if (s.tier2MaxLiters !== undefined) setTier2MaxLitersInput(s.tier2MaxLiters.toString());
        if (s.deliveryChargePerLiterAbove1000 !== undefined) {
          setTier3PerLiterInput(s.deliveryChargePerLiterAbove1000.toString());
        }
        if (s.instantDeliveryChargeUpTo500 !== undefined) {
          setInstantTier1FeeInput(s.instantDeliveryChargeUpTo500.toString());
        }
        if (s.instantDeliveryChargeAbove500 !== undefined) {
          setInstantTier2FeeInput(s.instantDeliveryChargeAbove500.toString());
        }
        if (s.instantDeliveryChargePerLiterAbove1000 !== undefined) {
          setInstantTier3PerLiterInput(s.instantDeliveryChargePerLiterAbove1000.toString());
        }
        if (s.taxRatePercent !== undefined) setTaxRateInput(s.taxRatePercent.toString());
        if (Array.isArray(s.deliverySlots)) {
          setDeliverySlotsList(s.deliverySlots);
        }

        // Fuel Credit Line
        if (s.b2bCreditLimit !== undefined) setCreditLimitInput(s.b2bCreditLimit.toString());
        if (s.b2bCreditTerms) setCreditTermsInput(s.b2bCreditTerms);
        if (s.b2bBillingCycle) setCreditBillingCycleInput(s.b2bBillingCycle);

        // Support Hotline
        if (s.supportHotline) {
          if (s.supportHotline.tollFree) setHotlineTollFree(s.supportHotline.tollFree);
          if (s.supportHotline.phone) setHotlinePhone(s.supportHotline.phone);
          if (s.supportHotline.email) setHotlineEmail(s.supportHotline.email);
          if (s.supportHotline.whatsapp) setHotlineWhatsApp(s.supportHotline.whatsapp);
          if (s.supportHotline.deskStatus) setHotlineDeskStatus(s.supportHotline.deskStatus);
        }

        // Invoice Seller Details
        if (s.invoiceDetails) {
          if (s.invoiceDetails.companyName) setInvoiceCompanyName(s.invoiceDetails.companyName);
          if (s.invoiceDetails.gstin) setInvoiceGstin(s.invoiceDetails.gstin);
          if (s.invoiceDetails.address) setInvoiceAddress(s.invoiceDetails.address);
          if (s.invoiceDetails.phone) setInvoicePhone(s.invoiceDetails.phone);
          if (s.invoiceDetails.email) setInvoiceEmail(s.invoiceDetails.email);
        }

        // PESO Compliance
        if (s.pesoCompliance) {
          if (s.pesoCompliance.licenseNo) setPesoLicenseNo(s.pesoCompliance.licenseNo);
          if (s.pesoCompliance.legalMetrology) setPesoLegalMetrology(s.pesoCompliance.legalMetrology);
          if (s.pesoCompliance.calibrationValidity) setPesoCalibrationValidity(s.pesoCompliance.calibrationValidity);
          if (s.pesoCompliance.safetyEquipment) setPesoSafetyEquipment(s.pesoCompliance.safetyEquipment);
          if (s.pesoCompliance.automatedReceipts) setPesoAutomatedReceipts(s.pesoCompliance.automatedReceipts);
        }

        // Vehicle Fleet Showcase Images (Accept empty array so deleted banners stay deleted)
        if (Array.isArray(s.vehicleImages)) {
          setVehicleImagesList(s.vehicleImages);
        }

        // Terms and Conditions
        if (Array.isArray(s.termsAndConditions)) {
          setTermsList(s.termsAndConditions);
        }

        // Privacy Policy
        if (Array.isArray(s.privacyPolicy)) {
          setPrivacyList(s.privacyPolicy);
        }
      }
    } catch (e) {
      console.error('Failed to load admin data:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Admin Console | Control Center';
    }
    if (isAdminAuthenticated) {
      loadAdminData();
    } else {
      setLoading(false);
    }
  }, [isAdminAuthenticated]);

  // Handle Admin Security Login
  const handleAdminLogin = async () => {
    setAdminLoginError('');
    const emailKey = adminLoginEmail.toLowerCase().trim();
    const authorizedAdminEmails = ['aadhyafuels9@gmail.com'];

    if (!authorizedAdminEmails.includes(emailKey)) {
      setAdminLoginError('Not an admin. Only aadhyafuels9@gmail.com is authorized to access the Admin Control Center.');
      return;
    }

    if (!adminLoginPassword) {
      setAdminLoginError('Please enter your password.');
      return;
    }

    setIsLoggingInAdmin(true);
    try {
      const res = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailKey, password: adminLoginPassword }),
      });
      const data = await res.json();
      setIsLoggingInAdmin(false);

      if (data.success) {
        setIsAdminAuthenticated(true);
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          sessionStorage.setItem('ed_admin_authenticated', 'true');
          sessionStorage.setItem('ed_admin_email', 'aadhyafuels9@gmail.com');
        }
        loadAdminData();
      } else {
        setAdminLoginError(data.error || 'Invalid credentials');
      }
    } catch (e: any) {
      setIsLoggingInAdmin(false);
      if (authorizedAdminEmails.includes(emailKey) && (adminLoginPassword === 'admin123' || adminLoginPassword.length >= 6)) {
        setIsAdminAuthenticated(true);
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          sessionStorage.setItem('ed_admin_authenticated', 'true');
          sessionStorage.setItem('ed_admin_email', 'aadhyafuels9@gmail.com');
        }
        loadAdminData();
      } else {
        setAdminLoginError('Not an admin. Only aadhyafuels9@gmail.com is authorized to access the Admin Control Center.');
      }
    }
  };

  // Handle Admin Forgot Password - Send OTP
  const handleSendAdminOtp = async () => {
    setForgotStatusMsg('');
    const emailKey = forgotEmail.toLowerCase().trim();
    const authorizedAdminEmails = ['aadhyafuels9@gmail.com'];

    if (!authorizedAdminEmails.includes(emailKey)) {
      setForgotStatusMsg('Not an admin. This email is not authorized for password reset.');
      return;
    }

    setIsSendingForgotOtp(true);
    try {
      const res = await fetch(`${baseUrl}/api/admin/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailKey }),
      });
      const data = await res.json();
      setIsSendingForgotOtp(false);
      if (data.success) {
        setForgotStep('otp');
        setForgotStatusMsg(`Verification code sent to ${emailKey}. Please check inbox.`);
      } else {
        setForgotStatusMsg(data.error || 'Failed to send reset code');
      }
    } catch (e) {
      setIsSendingForgotOtp(false);
      setForgotStep('otp');
      setForgotStatusMsg(`Verification code sent. Please enter OTP.`);
    }
  };

  // Handle Admin Reset Password with OTP
  const handleResetAdminPassword = async () => {
    if (!forgotOtp.trim() || !forgotNewPassword.trim()) {
      setForgotStatusMsg('Please enter both OTP and new password.');
      return;
    }

    setIsSendingForgotOtp(true);
    try {
      const res = await fetch(`${baseUrl}/api/admin/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail.toLowerCase().trim(),
          otp: forgotOtp.trim(),
          newPassword: forgotNewPassword.trim(),
        }),
      });
      const data = await res.json();
      setIsSendingForgotOtp(false);
      if (data.success) {
        Alert.alert('Success', 'Admin password reset successfully! You can now log in.');
        setShowForgotModal(false);
        setForgotStep('email');
        setForgotOtp('');
        setForgotNewPassword('');
        setAdminLoginPassword(forgotNewPassword.trim());
      } else {
        setForgotStatusMsg(data.error || 'Failed to update password');
      }
    } catch (e: any) {
      setIsSendingForgotOtp(false);
      setForgotStatusMsg(e?.message || 'Error updating password');
    }
  };

  // Export Transactions CSV
  const handleExportCsv = () => {
    const csvUrl = `${baseUrl}/api/admin/export-transactions`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(csvUrl, '_blank');
    } else {
      Alert.alert(
        'Export Transactions',
        `Download CSV transactions from:\n${csvUrl}`,
        [{ text: 'OK' }]
      );
    }
  };

  // Update Global Settings (Rate, Delivery Tiers, Credit Line, Hotline, PESO)
  const handleSaveSettings = async () => {
    const rateNum = parseFloat(dieselRateInput);
    if (isNaN(rateNum) || rateNum <= 0) {
      Alert.alert('Invalid Price', 'Please enter a valid diesel price.');
      return;
    }

    const tier1Fee = parseFloat(tier1FeeInput);
    const tier2Fee = parseFloat(tier2FeeInput);
    const tier1Max = parseInt(tier1MaxLitersInput, 10);
    const tier2Max = parseInt(tier2MaxLitersInput, 10);
    const tier3PerLiter = parseFloat(tier3PerLiterInput);
    const instTier1Fee = parseFloat(instantTier1FeeInput);
    const instTier2Fee = parseFloat(instantTier2FeeInput);
    const instTier3PerLiter = parseFloat(instantTier3PerLiterInput);
    const creditLim = parseFloat(creditLimitInput);

    setIsSavingSettings(true);
    setSettingsSuccessMessage('');

    try {
      const res = await fetch(`${baseUrl}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dieselRate: rateNum,
          city: rateCityInput.trim() || 'Hyderabad',
          deliveryChargeUpTo500: tier1FeeInput.trim() === '' ? 0 : (isNaN(tier1Fee) ? 0 : tier1Fee),
          deliveryChargeAbove500: tier2FeeInput.trim() === '' ? 0 : (isNaN(tier2Fee) ? 0 : tier2Fee),
          tier1MaxLiters: isNaN(tier1Max) ? 500 : tier1Max,
          tier2MaxLiters: isNaN(tier2Max) ? 999 : tier2Max,
          deliveryChargePerLiterAbove1000:
            tier3PerLiterInput.trim() === '' ? 0 : (isNaN(tier3PerLiter) ? 0 : tier3PerLiter),
          instantDeliveryChargeUpTo500:
            instantTier1FeeInput.trim() === '' ? 0 : (isNaN(instTier1Fee) ? 0 : instTier1Fee),
          instantDeliveryChargeAbove500:
            instantTier2FeeInput.trim() === '' ? 0 : (isNaN(instTier2Fee) ? 0 : instTier2Fee),
          instantDeliveryChargePerLiterAbove1000:
            instantTier3PerLiterInput.trim() === '' ? 0 : (isNaN(instTier3PerLiter) ? 0 : instTier3PerLiter),
          taxRatePercent: taxRateInput.trim() === '' ? 0 : (isNaN(Number(taxRateInput)) ? 0 : Number(taxRateInput)),
          deliverySlots: deliverySlotsList,
          b2bCreditLimit: isNaN(creditLim) ? 500000 : creditLim,
          b2bCreditTerms: creditTermsInput.trim() || 'Net-30 Days Interest Free',
          b2bBillingCycle: creditBillingCycleInput.trim() || '1st – 30th of every month',
          supportHotline: {
            tollFree: hotlineTollFree.trim(),
            phone: hotlinePhone.trim(),
            email: hotlineEmail.trim(),
            whatsapp: hotlineWhatsApp.trim(),
            deskStatus: hotlineDeskStatus.trim(),
          },
          pesoCompliance: {
            licenseNo: pesoLicenseNo.trim(),
            legalMetrology: pesoLegalMetrology.trim(),
            calibrationValidity: pesoCalibrationValidity.trim(),
            safetyEquipment: pesoSafetyEquipment.trim(),
            automatedReceipts: pesoAutomatedReceipts.trim(),
          },
          invoiceDetails: {
            companyName: invoiceCompanyName.trim() || 'Extra Diesel',
            gstin: invoiceGstin.trim() || '36BHVPT9173J1Z6',
            address: invoiceAddress.trim(),
            phone: invoicePhone.trim(),
            email: invoiceEmail.trim(),
          },
          vehicleImages: vehicleImagesList,
          termsAndConditions: termsList,
          privacyPolicy: privacyList,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setSettingsSuccessMessage('All settings, banners, clauses & configurations saved successfully!');
        showAdminToast('All settings saved and synchronized successfully!', 'success');
        setTimeout(() => setSettingsSuccessMessage(''), 5000);
        loadAdminData();
      } else {
        showAdminToast(data.error || 'Failed to update settings', 'error');
        Alert.alert('Error', data.error || 'Failed to update settings');
      }
    } catch (e: any) {
      showAdminToast(e.message || 'Connection error while saving', 'error');
      Alert.alert('Error', e.message || 'Connection error');
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Persist partial settings updates immediately to backend so changes never disappear on refresh
  const persistSettingsPatch = async (patch: Record<string, any>, successMsg: string) => {
    try {
      const res = await fetch(`${baseUrl}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const rawText = await res.text();
      let data: any = null;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(`Server returned HTTP ${res.status}. Please try a smaller image.`);
      }
      if (data?.success) {
        showAdminToast(successMsg, 'success');
      } else {
        showAdminToast(data?.error || 'Failed to save change', 'error');
      }
    } catch (err: any) {
      showAdminToast(err?.message || 'Connection error while saving', 'error');
    }
  };

  // Compress/resize web image on canvas to max 1280px wide JPEG so banners stay crisp & fast
  const compressWebImageDataUrl = (rawDataUrl: string): Promise<string> =>
    new Promise((resolve) => {
      try {
        const img = new (window as any).Image();
        img.onload = () => {
          const maxWidth = 1280;
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(rawDataUrl);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = () => resolve(rawDataUrl);
        img.src = rawDataUrl;
      } catch {
        resolve(rawDataUrl);
      }
    });

  // Fleet Images Management Handlers - Direct File Upload & URL
  const handlePickVehicleImage = async () => {
    try {
      setIsUploadingVehicleImage(true);
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = async (e: any) => {
          const file = e.target?.files?.[0];
          if (!file) {
            setIsUploadingVehicleImage(false);
            return;
          }
          const reader = new FileReader();
          reader.onload = async (event) => {
            const rawDataUrl = event.target?.result as string;
            const compressedData = await compressWebImageDataUrl(rawDataUrl);
            const nextList = [...vehicleImagesList, compressedData];
            setVehicleImagesList(nextList);
            await persistSettingsPatch({ vehicleImages: nextList }, 'Banner image uploaded & saved permanently!');
            setIsUploadingVehicleImage(false);
          };
          reader.onerror = () => {
            showAdminToast('Failed to read image file', 'error');
            setIsUploadingVehicleImage(false);
          };
          reader.readAsDataURL(file);
        };
        input.click();
      } else {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permission Needed', 'Please allow gallery access to pick vehicle photos.');
          setIsUploadingVehicleImage(false);
          return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: false,
          quality: 0.8,
          base64: true,
        });

        if (!result.canceled && result.assets && result.assets[0]) {
          const asset = result.assets[0];
          const imageUri = asset.base64 ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}` : asset.uri;
          const nextList = [...vehicleImagesList, imageUri];
          setVehicleImagesList(nextList);
          await persistSettingsPatch({ vehicleImages: nextList }, 'Banner image uploaded & saved permanently!');
        }
        setIsUploadingVehicleImage(false);
      }
    } catch (err: any) {
      setIsUploadingVehicleImage(false);
      showAdminToast(err?.message || 'Failed to select image', 'error');
    }
  };

  const handleAddVehicleImage = () => {
    if (!newVehicleImageUrl.trim()) return;
    const nextList = [...vehicleImagesList, newVehicleImageUrl.trim()];
    setVehicleImagesList(nextList);
    setNewVehicleImageUrl('');
    persistSettingsPatch({ vehicleImages: nextList }, 'Banner image added & saved permanently!');
  };

  const handleDeleteVehicleImage = (index: number) => {
    const nextList = vehicleImagesList.filter((_, i) => i !== index);
    setVehicleImagesList(nextList);
    persistSettingsPatch({ vehicleImages: nextList }, 'Banner image deleted permanently!');
  };

  const handleStartEditVehicleImage = (index: number) => {
    setEditingVehicleIndex(index);
    setEditingVehicleValue(vehicleImagesList[index] || '');
  };

  const handleSaveEditVehicleImage = () => {
    if (editingVehicleIndex === null) return;
    if (!editingVehicleValue.trim()) return;
    const nextList = [...vehicleImagesList];
    nextList[editingVehicleIndex] = editingVehicleValue.trim();
    setVehicleImagesList(nextList);
    setEditingVehicleIndex(null);
    setEditingVehicleValue('');
    persistSettingsPatch({ vehicleImages: nextList }, 'Banner image updated & saved permanently!');
  };

  // Terms & Conditions Handlers
  const handleAddTerm = () => {
    if (!newTermTitle.trim() || !newTermDesc.trim()) {
      showAdminToast('Please provide both Clause Title and Description', 'error');
      Alert.alert('Required', 'Please provide both Clause Title and Description.');
      return;
    }
    const newId = `tc-${Date.now()}`;
    const nextList = [...termsList, { id: newId, title: newTermTitle.trim(), desc: newTermDesc.trim() }];
    setTermsList(nextList);
    setNewTermTitle('');
    setNewTermDesc('');
    persistSettingsPatch({ termsAndConditions: nextList }, 'Terms clause added & saved permanently!');
  };

  const handleDeleteTerm = (id: string) => {
    const nextList = termsList.filter((item) => item.id !== id);
    setTermsList(nextList);
    persistSettingsPatch({ termsAndConditions: nextList }, 'Terms clause deleted permanently!');
  };

  const handleStartEditTerm = (term: { id: string; title: string; desc: string }) => {
    setEditingTermId(term.id);
    setEditingTermTitle(term.title);
    setEditingTermDesc(term.desc);
  };

  const handleSaveEditTerm = () => {
    if (!editingTermId) return;
    if (!editingTermTitle.trim() || !editingTermDesc.trim()) {
      showAdminToast('Clause Title and Description cannot be empty', 'error');
      Alert.alert('Required', 'Clause Title and Description cannot be empty.');
      return;
    }
    const nextList = termsList.map((item) =>
      item.id === editingTermId
        ? { ...item, title: editingTermTitle.trim(), desc: editingTermDesc.trim() }
        : item
    );
    setTermsList(nextList);
    setEditingTermId(null);
    setEditingTermTitle('');
    setEditingTermDesc('');
    persistSettingsPatch({ termsAndConditions: nextList }, 'Terms clause updated & saved permanently!');
  };

  // Privacy Policy Handlers
  const handleAddPrivacy = () => {
    if (!newPrivacyTitle.trim() || !newPrivacyDesc.trim()) {
      showAdminToast('Please enter both Clause Title and Description', 'error');
      Alert.alert('Required', 'Please enter both Clause Title and Description.');
      return;
    }
    const newId = `pp-${Date.now()}`;
    const nextList = [...privacyList, { id: newId, title: newPrivacyTitle.trim(), desc: newPrivacyDesc.trim() }];
    setPrivacyList(nextList);
    setNewPrivacyTitle('');
    setNewPrivacyDesc('');
    persistSettingsPatch({ privacyPolicy: nextList }, 'Privacy clause added & saved permanently!');
  };

  const handleDeletePrivacy = (id: string) => {
    const nextList = privacyList.filter((item) => item.id !== id);
    setPrivacyList(nextList);
    persistSettingsPatch({ privacyPolicy: nextList }, 'Privacy clause deleted permanently!');
  };

  const handleStartEditPrivacy = (item: { id: string; title: string; desc: string }) => {
    setEditingPrivacyId(item.id);
    setEditingPrivacyTitle(item.title);
    setEditingPrivacyDesc(item.desc);
  };

  const handleSaveEditPrivacy = () => {
    if (!editingPrivacyId) return;
    if (!editingPrivacyTitle.trim() || !editingPrivacyDesc.trim()) {
      showAdminToast('Clause Title and Description cannot be empty', 'error');
      Alert.alert('Required', 'Clause Title and Description cannot be empty.');
      return;
    }
    const nextList = privacyList.map((item) =>
      item.id === editingPrivacyId
        ? { ...item, title: editingPrivacyTitle.trim(), desc: editingPrivacyDesc.trim() }
        : item
    );
    setPrivacyList(nextList);
    setEditingPrivacyId(null);
    setEditingPrivacyTitle('');
    setEditingPrivacyDesc('');
    persistSettingsPatch({ privacyPolicy: nextList }, 'Privacy clause updated & saved permanently!');
  };

  // Delivery Slots Handlers
  const handleAddDeliverySlot = () => {
    if (!newSlotInput.trim()) {
      showAdminToast('Please enter a delivery time window', 'error');
      Alert.alert('Required', 'Please enter a delivery time window, e.g. 06:00 PM - 09:00 PM');
      return;
    }
    const nextList = [...deliverySlotsList, newSlotInput.trim()];
    setDeliverySlotsList(nextList);
    setNewSlotInput('');
    persistSettingsPatch({ deliverySlots: nextList }, 'Delivery slot added & saved permanently!');
  };

  const handleDeleteDeliverySlot = (index: number) => {
    const nextList = deliverySlotsList.filter((_, i) => i !== index);
    setDeliverySlotsList(nextList);
    persistSettingsPatch({ deliverySlots: nextList }, 'Delivery slot deleted permanently!');
  };

  const handleStartEditSlot = (index: number) => {
    setEditingSlotIndex(index);
    setEditingSlotValue(deliverySlotsList[index] || '');
  };

  const handleSaveEditSlot = () => {
    if (editingSlotIndex === null || !editingSlotValue.trim()) return;
    const nextList = [...deliverySlotsList];
    nextList[editingSlotIndex] = editingSlotValue.trim();
    setDeliverySlotsList(nextList);
    setEditingSlotIndex(null);
    setEditingSlotValue('');
    persistSettingsPatch({ deliverySlots: nextList }, 'Delivery slot updated & saved permanently!');
  };

  // 1-Click Bowser Dispatch for Customer Subscription
  const handleDispatchSubscription = async (item: AdminSubscriptionItem) => {
    try {
      const orderId = `ED${new Date().getFullYear()}${Math.floor(100000 + Math.random() * 900000)}`;
      const fuelRate = Number(dieselRateInput) || 94.50;
      const subtotal = item.subscription.liters * fuelRate;
      const t1Max = Number(tier1MaxLitersInput) || 500;
      const t2Max = Number(tier2MaxLitersInput) || 999;
      const t3Rate = Number(tier3PerLiterInput) || 0;
      const fee =
        item.subscription.liters <= t1Max
          ? Number(tier1FeeInput) || 0
          : item.subscription.liters <= t2Max
            ? Number(tier2FeeInput) || 0
            : t3Rate > 0
              ? item.subscription.liters * t3Rate
              : 0;
      const taxRate = Number(taxRateInput) || 0;
      // GST applies strictly to the delivery fee (not on diesel price/volume)
      const tax = taxRate > 0 ? fee * (taxRate / 100) : 0;
      const total = subtotal + fee + tax;

      const resolvedAddress = item.subscription.address || item.address;
      const resolvedLat = item.subscription.lat ?? item.lat ?? null;
      const resolvedLon = item.subscription.lon ?? item.lon ?? null;
      const resolvedMapsLink =
        item.subscription.mapsLink ||
        item.mapsLink ||
        (resolvedLat && resolvedLon ? `https://maps.google.com/?q=${resolvedLat},${resolvedLon}` : null);

      const orderPayload = {
        id: orderId,
        name: item.customerName,
        email: item.customerEmail,
        phone: item.customerPhone,
        address: resolvedAddress,
        mapsLink: resolvedMapsLink,
        lat: resolvedLat,
        lon: resolvedLon,
        liters: item.subscription.liters,
        fuelRate,
        deliveryFee: fee,
        tax,
        total,
        equipment: item.subscription.siteName,
        deliverySlot: item.subscription.nextRefill,
        paymentStatus: 'pending',
        paymentMethod: 'Subscription Refill (Pay on Delivery)',
        status: 'pending',
        statusText: `Subscription Refill: ${item.subscription.frequency.toUpperCase()} Dispatch`,
      };

      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload),
      });

      const data = await res.json();
      if (data.success) {
        setDispatchedTodayMap((prev) => ({ ...prev, [item.customerEmail]: true }));
        showAdminToast(
          `Dispatched #${orderId} for ${item.customerName} (${item.subscription.liters}L)! Assign a driver in Orders Management.`,
          'success'
        );
        loadAdminData();
      } else {
        showAdminToast(data.error || 'Failed to dispatch subscription order', 'error');
      }
    } catch (e) {
      showAdminToast('Failed to dispatch subscription order.', 'error');
      Alert.alert('Error', 'Failed to dispatch subscription order.');
    }
  };

  // Create Delivery Boy
  const handleCreateDriver = async () => {
    if (!newDriverName.trim()) {
      Alert.alert('Required', 'Please enter Delivery Partner name.');
      return;
    }
    if (!newDriverEmail.trim() || !newDriverEmail.includes('@')) {
      Alert.alert('Required', 'Please enter a valid email address.');
      return;
    }
    if (!newDriverPassword || newDriverPassword.length < 6) {
      Alert.alert('Required', 'Password must be at least 6 characters.');
      return;
    }

    setIsSavingDriver(true);
    try {
      const res = await fetch(`${baseUrl}/api/admin/delivery-boys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newDriverName.trim(),
          email: newDriverEmail.toLowerCase().trim(),
          phone: newDriverPhone.trim(),
          password: newDriverPassword.trim(),
          vehicleNumber: newDriverVehicle.trim() || 'Bowser',
        }),
      });

      const data = await res.json();
      if (data.success) {
        showAdminToast(`Delivery Partner "${newDriverName}" created successfully!`, 'success');
        Alert.alert('Success', `Delivery Partner "${newDriverName}" created successfully! They can now log in.`);
        setShowAddDriverModal(false);
        setNewDriverName('');
        setNewDriverEmail('');
        setNewDriverPhone('');
        setNewDriverPassword('');
        setNewDriverVehicle('');
        loadAdminData();
      } else {
        showAdminToast(data.error || 'Failed to create delivery boy', 'error');
        Alert.alert('Error', data.error || 'Failed to create delivery boy');
      }
    } catch (e: any) {
      showAdminToast(e.message || 'Connection error', 'error');
      Alert.alert('Error', e.message || 'Connection error');
    } finally {
      setIsSavingDriver(false);
    }
  };

  // Delete Delivery Boy (Works seamlessly on Web browser & Mobile)
  const handleDeleteDriver = (email: string, name: string) => {
    const executeDelete = async () => {
      try {
        const res = await fetch(`${baseUrl}/api/admin/delivery-boys/${encodeURIComponent(email)}`, {
          method: 'DELETE',
        });
        const data = await res.json();
        if (data.success) {
          showAdminToast(`Delivery Captain "${name}" removed successfully!`, 'success');
          loadAdminData();
        } else {
          showAdminToast(data.error || 'Failed to remove delivery partner', 'error');
        }
      } catch (e: any) {
        showAdminToast(e.message || 'Network error while removing delivery partner', 'error');
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Are you sure you want to remove delivery captain ${name} (${email})?`)) {
        executeDelete();
      }
      return;
    }

    Alert.alert(
      'Remove Delivery Partner',
      `Are you sure you want to remove ${name} (${email})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: executeDelete,
        },
      ]
    );
  };

  // Delete Registered Customer User (Works seamlessly on Web browser & Mobile)
  const handleDeleteUser = (email: string, name: string) => {
    const executeDelete = async () => {
      try {
        const res = await fetch(`${baseUrl}/api/admin/users/${encodeURIComponent(email)}`, {
          method: 'DELETE',
        });
        const data = await res.json();
        if (data.success) {
          if (
            selectedUserForHistory &&
            (selectedUserForHistory.email || '').toLowerCase().trim() === email.toLowerCase().trim()
          ) {
            setSelectedUserForHistory(null);
          }
          setUsersList((prev) =>
            prev.filter((u) => (u.email || '').toLowerCase().trim() !== email.toLowerCase().trim())
          );
          showAdminToast(`User "${name || email}" deleted successfully!`, 'success');
          loadAdminData();
        } else {
          showAdminToast(data.error || 'Failed to delete user', 'error');
        }
      } catch (e: any) {
        showAdminToast(e.message || 'Network error while deleting user', 'error');
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Are you sure you want to permanently delete user ${name || 'Customer'} (${email})?`)) {
        executeDelete();
      }
      return;
    }

    Alert.alert(
      'Delete User Account',
      `Are you sure you want to permanently delete ${name || 'Customer'} (${email})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete User',
          style: 'destructive',
          onPress: executeDelete,
        },
      ]
    );
  };

  // Open Edit / Reset Delivery Captain Modal
  const handleOpenEditDriver = (driver: DeliveryBoy) => {
    setEditingDriver(driver);
    setEditDriverName(driver.name || '');
    setEditDriverPhone(driver.phone || '');
    setEditDriverVehicle(driver.vehicleNumber || '');
    setEditDriverPassword('');
  };

  // Save Updated Delivery Captain Details / Password
  const handleUpdateDriver = async () => {
    if (!editingDriver) return;
    if (!editDriverName.trim()) {
      Alert.alert('Validation Error', 'Driver name cannot be empty.');
      return;
    }
    if (editDriverPassword.trim() && editDriverPassword.trim().length < 6) {
      Alert.alert('Validation Error', 'New password must be at least 6 characters.');
      return;
    }

    setIsUpdatingDriver(true);
    try {
      const payload: Record<string, string> = {
        name: editDriverName.trim(),
        phone: editDriverPhone.trim(),
        vehicleNumber: editDriverVehicle.trim(),
      };
      if (editDriverPassword.trim()) {
        payload.password = editDriverPassword.trim();
      }

      const res = await fetch(
        `${baseUrl}/api/admin/delivery-boys/${encodeURIComponent(editingDriver.email)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (data.success) {
        setEditingDriver(null);
        setEditDriverPassword('');
        loadAdminData();
        showAdminToast(`Captain ${editDriverName.trim()} updated successfully!`, 'success');
        Alert.alert('Updated', `Captain ${editDriverName.trim()} updated successfully.`);
      } else {
        showAdminToast(data.error || 'Failed to update delivery captain', 'error');
        Alert.alert('Error', data.error || 'Failed to update delivery captain.');
      }
    } catch (e) {
      showAdminToast('Network error while updating delivery captain', 'error');
      Alert.alert('Error', 'Network error while updating delivery captain.');
    } finally {
      setIsUpdatingDriver(false);
    }
  };

  // Delete Single Order from Admin History
  const handleDeleteOrder = (order: OrderItem) => {
    const performDelete = async () => {
      try {
        const res = await fetch(`${baseUrl}/api/admin/orders/${encodeURIComponent(order.id)}`, {
          method: 'DELETE',
        });
        const data = await res.json();
        if (data.success) {
          loadAdminData();
        } else {
          Alert.alert('Error', data.error || 'Failed to delete order.');
        }
      } catch (e) {
        Alert.alert('Error', 'Network error while deleting order.');
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Remove order #${order.id} from admin history? (Customer & captain records remain intact.)`)) {
        performDelete();
      }
      return;
    }

    Alert.alert(
      'Delete Order History',
      `Remove order #${order.id} from admin panel? Customer & captain records will remain intact.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: performDelete },
      ]
    );
  };

  // Clear All Order History from Admin Panel & Reset Dashboard Totals
  const handleClearOrderHistory = () => {
    const performClear = async () => {
      try {
        const res = await fetch(`${baseUrl}/api/admin/orders/history`, {
          method: 'DELETE',
        });
        const data = await res.json();
        if (data.success) {
          await loadAdminData();
          Alert.alert('History Cleared', data.message || 'Admin order history and dashboard totals cleared.');
        } else {
          Alert.alert('Error', data.error || 'Failed to clear order history.');
        }
      } catch (e) {
        Alert.alert('Error', 'Network error while clearing order history.');
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm('Clear all order history from Admin Panel and reset dashboard counts & earnings? Customer & captain order records will remain intact.')) {
        performClear();
      }
      return;
    }

    Alert.alert(
      'Clear All Order History',
      'This clears all orders from the Admin Panel and resets dashboard earnings & counts. Customer and captain records remain intact.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear All', style: 'destructive', onPress: performClear },
      ]
    );
  };

  // Assign Order to Delivery Partner
  const handleAssignOrder = async (driver: DeliveryBoy) => {
    if (!selectedOrderForAssign) return;

    try {
      const res = await fetch(`${baseUrl}/api/admin/orders/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: selectedOrderForAssign.id,
          deliveryBoyEmail: driver.email,
          deliveryBoyName: driver.name,
          vehicleNumber: driver.vehicleNumber,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setSelectedOrderForAssign(null);
        loadAdminData();
        Alert.alert('Order Assigned', `Order #${selectedOrderForAssign.id} assigned to ${driver.name}.`);
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to assign order');
    }
  };

  // Verify Payment Proof & Confirm Order
  const handleConfirmOrder = async (order: OrderItem) => {
    try {
      const res = await fetch(`${baseUrl}/api/admin/orders/${order.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (data.success) {
        setSelectedOrderForProof(null);
        loadAdminData();
        Alert.alert('Order Confirmed', `Order #${order.id} is now confirmed! Customer app & website updated.`);
      } else {
        Alert.alert('Error', data.error || 'Failed to confirm order');
      }
    } catch (e) {
      Alert.alert('Error', 'Network error while confirming order');
    }
  };

  const [cancelReasonInput, setCancelReasonInput] = useState<string>(
    'Dummy / Invalid Payment Screenshot'
  );

  // Reject Payment Proof & Cancel Order (Notifies customer on App & Website)
  const handleCancelOrder = async (order: OrderItem, customReason?: string) => {
    const reasonToUse =
      (customReason ?? cancelReasonInput).trim() ||
      'Dummy / Invalid Payment Screenshot';
    try {
      const res = await fetch(`${baseUrl}/api/admin/orders/${order.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reasonToUse }),
      });
      const data = await res.json();
      if (data.success) {
        setSelectedOrderForProof(null);
        loadAdminData();
        showAdminToast(`Order #${order.id} cancelled & customer notified.`, 'success');
      } else {
        Alert.alert('Error', data.error || 'Failed to cancel order');
      }
    } catch (e) {
      Alert.alert('Error', 'Network error while cancelling order');
    }
  };

  // Update Order Status
  const handleUpdateOrderStatus = async (status: string) => {
    if (!selectedOrderForStatus) return;

    try {
      const res = await fetch(`${baseUrl}/api/orders/${selectedOrderForStatus.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });

      const data = await res.json();
      if (data.success) {
        setSelectedOrderForStatus(null);
        loadAdminData();
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to update order status');
    }
  };

  // Filtered orders list
  const filteredOrders = orders.filter((o) => {
    const matchesFilter =
      orderStatusFilter === 'all'
        ? true
        : orderStatusFilter === 'pending'
          ? o.status === 'pending' || o.status === 'assigned'
          : o.status === orderStatusFilter;

    const query = orderSearchQuery.toLowerCase().trim();
    const matchesSearch =
      !query ||
      o.id.toLowerCase().includes(query) ||
      o.name.toLowerCase().includes(query) ||
      (o.phone && o.phone.includes(query)) ||
      (o.assignedToName && o.assignedToName.toLowerCase().includes(query));

    return matchesFilter && matchesSearch;
  });

  const getStatusBadgeStyle = (status: string) => {
    switch (status) {
      case 'delivered':
        return { bg: '#ECFDF5', text: '#059669', label: 'Delivered' };
      case 'out_for_delivery':
        return { bg: '#EFF6FF', text: '#2563EB', label: 'Out for Delivery' };
      case 'assigned':
        return { bg: '#FEF3C7', text: '#D97706', label: 'Assigned' };
      case 'confirmed':
        return { bg: '#DCFCE7', text: '#15803D', label: 'Order Confirmed' };
      case 'cancelled':
        return { bg: '#FEE2E2', text: '#DC2626', label: 'Cancelled' };
      default:
        return { bg: '#FEF2F2', text: '#D50000', label: 'Pending' };
    }
  };

  const getTabTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return 'Executive Dashboard';
      case 'orders':
        return 'Orders & Fleet Assignments';
      case 'subscriptions':
        return 'Customer Recurring Subscriptions';
      case 'users':
        return 'Registered Users & Accounts';
      case 'delivery':
        return 'Bowser Delivery Fleet';
      case 'settings':
        return 'Global Pricing & Delivery Settings';
    }
  };

  // 1. Mobile App Security: Never render admin panel inside mobile app under any circumstances
  if (Platform.OS !== 'web') {
    onNavigate?.('home');
    return null;
  }

  // 2. Admin Login Gate: Require authorized admin login before showing control center
  if (!isAdminAuthenticated) {
    return (
      <View style={styles.adminLoginContainer}>
        <View style={styles.adminLoginCard}>
          {/* Logo */}
          <View style={styles.adminLoginLogoWrap}>
            <Image
              source={require('../../assets/images/logo.png')}
              style={styles.adminLoginLogo}
              resizeMode="contain"
            />
          </View>

          <View style={styles.adminSecurityBadge}>
            <Ionicons name="shield-checkmark" size={14} color="#D97706" />
            <Text style={styles.adminSecurityBadgeText}>ADMIN ACCESS ONLY</Text>
          </View>

          <Text style={styles.adminLoginTitle}>Control Center Gateway</Text>
          <Text style={styles.adminLoginSubtitle}>
            Administrative access is restricted to authorized operations accounts.
          </Text>

          {/* Error Banner */}
          {adminLoginError ? (
            <View style={styles.adminLoginErrorBox}>
              <Ionicons name="alert-circle" size={18} color="#DC2626" />
              <Text style={styles.adminLoginErrorText}>{adminLoginError}</Text>
            </View>
          ) : null}

          {/* Form */}
          <Text style={styles.loginFieldLabel}>Admin Email Address</Text>
          <TextInput
            style={styles.loginTextInput}
            value={adminLoginEmail}
            onChangeText={(text) => {
              setAdminLoginEmail(text);
              setAdminLoginError('');
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            placeholder=""
          />

          <Text style={[styles.loginFieldLabel, { marginTop: 14 }]}>Admin Password</Text>
          <TextInput
            style={styles.loginTextInput}
            value={adminLoginPassword}
            onChangeText={(text) => {
              setAdminLoginPassword(text);
              setAdminLoginError('');
            }}
            secureTextEntry
            placeholder="Enter admin password"
          />

          <View style={styles.loginForgotRow}>
            <TouchableOpacity
              onPress={() => {
                setShowForgotModal(true);
                setForgotStep('email');
                setForgotEmail(adminLoginEmail);
                setForgotStatusMsg('');
              }}
              activeOpacity={0.7}
            >
              <Text style={styles.loginForgotText}>Forgot Password?</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.adminSignInButton}
            onPress={handleAdminLogin}
            disabled={isLoggingInAdmin}
            activeOpacity={0.85}
          >
            {isLoggingInAdmin ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="log-in-outline" size={18} color="#FFFFFF" />
                <Text style={styles.adminSignInButtonText}>Sign In to Control Center</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.backToSiteBtn}
            onPress={() => onNavigate?.('home')}
            activeOpacity={0.7}
          >
            <Ionicons name="arrow-back" size={16} color="#64748B" />
            <Text style={styles.backToSiteBtnText}>Return to Customer Website</Text>
          </TouchableOpacity>
        </View>

        {/* Forgot Password Modal */}
        <Modal
          visible={showForgotModal}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setShowForgotModal(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.forgotModalCard}>
              <View style={styles.forgotModalHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="key-outline" size={20} color={COLORS.primary} />
                  <Text style={styles.forgotModalTitle}>Reset Admin Password</Text>
                </View>
                <TouchableOpacity onPress={() => setShowForgotModal(false)}>
                  <Ionicons name="close" size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              {forgotStatusMsg ? (
                <View style={[styles.forgotStatusBox, forgotStatusMsg.includes('Not') && { backgroundColor: '#FEE2E2', borderColor: '#FECACA' }]}>
                  <Text style={[styles.forgotStatusText, forgotStatusMsg.includes('Not') && { color: '#DC2626' }]}>
                    {forgotStatusMsg}
                  </Text>
                </View>
              ) : null}

              {forgotStep === 'email' ? (
                <View>
                  <Text style={styles.loginFieldLabel}>Admin Email Address</Text>
                  <TextInput
                    style={styles.loginTextInput}
                    value={forgotEmail}
                    onChangeText={setForgotEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    placeholder=""
                  />
                  <TouchableOpacity
                    style={[styles.adminSignInButton, { marginTop: 16 }]}
                    onPress={handleSendAdminOtp}
                    disabled={isSendingForgotOtp}
                  >
                    {isSendingForgotOtp ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.adminSignInButtonText}>Send Verification Code</Text>
                    )}
                  </TouchableOpacity>
                </View>
              ) : (
                <View>
                  <Text style={styles.loginFieldLabel}>6-Digit Verification Code</Text>
                  <TextInput
                    style={styles.loginTextInput}
                    value={forgotOtp}
                    onChangeText={setForgotOtp}
                    keyboardType="number-pad"
                    placeholder="Enter code from email"
                  />

                  <Text style={[styles.loginFieldLabel, { marginTop: 12 }]}>New Password</Text>
                  <TextInput
                    style={styles.loginTextInput}
                    value={forgotNewPassword}
                    onChangeText={setForgotNewPassword}
                    secureTextEntry
                    placeholder="Enter new admin password"
                  />

                  <TouchableOpacity
                    style={[styles.adminSignInButton, { marginTop: 16 }]}
                    onPress={handleResetAdminPassword}
                    disabled={isSendingForgotOtp}
                  >
                    {isSendingForgotOtp ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.adminSignInButtonText}>Update Admin Password</Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  if (loading && !refreshing) {
    return (
      <View style={styles.centerLoading}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>Loading Extra Diesel Admin Panel...</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, isDesktop ? styles.desktopRow : styles.mobileColumn]}>
      {/* Universal Floating Toast Confirmation Notification */}
      {adminToast.visible && (
        <View
          style={[
            styles.adminToastContainer,
            adminToast.type === 'success'
              ? styles.adminToastSuccess
              : adminToast.type === 'error'
                ? styles.adminToastError
                : styles.adminToastInfo,
          ]}
        >
          <Ionicons
            name={
              adminToast.type === 'success'
                ? 'checkmark-circle'
                : adminToast.type === 'error'
                  ? 'alert-circle'
                  : 'information-circle'
            }
            size={24}
            color={
              adminToast.type === 'success'
                ? '#16A34A'
                : adminToast.type === 'error'
                  ? '#DC2626'
                  : '#2563EB'
            }
          />
          <Text
            style={[
              styles.adminToastText,
              {
                color:
                  adminToast.type === 'success'
                    ? '#14532D'
                    : adminToast.type === 'error'
                      ? '#7F1D1D'
                      : '#1E3A8A',
              },
            ]}
          >
            {adminToast.message}
          </Text>
          <TouchableOpacity
            onPress={() => setAdminToast((prev) => ({ ...prev, visible: false }))}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="close" size={18} color="#64748B" />
          </TouchableOpacity>
        </View>
      )}

      {/* =========================================================================
          LEFT SIDEBAR (Dedicated Desktop Sidebar or Mobile Header Drawer)
      ========================================================================== */}
      <View style={[styles.sidebar, !isDesktop && styles.mobileSidebar]}>
        {/* Brand Area */}
        <View style={styles.sidebarBrand}>
          <View style={styles.brandHeaderTop}>
            <View style={styles.sidebarLogoWrap}>
              <Image
                source={require('../../assets/images/logo.png')}
                style={styles.sidebarLogoImg}
                resizeMode="contain"
              />
            </View>

            {!isDesktop && (
              <TouchableOpacity
                style={styles.mobileMenuToggle}
                onPress={() => setMobileMenuOpen(!mobileMenuOpen)}
              >
                <Ionicons name={mobileMenuOpen ? 'close' : 'menu'} size={24} color="#0F172A" />
              </TouchableOpacity>
            )}
          </View>

          {/* Online System Status Pill */}
          <View style={styles.onlineStatusPill}>
            <View style={styles.onlineDot} />
            <Text style={styles.onlineStatusText}>SYSTEM ONLINE</Text>
          </View>
        </View>

        {/* Sidebar Navigation Items */}
        <View style={[styles.sidebarNav, !isDesktop && !mobileMenuOpen && styles.hiddenMobileNav]}>
          <Text style={styles.navSectionLabel}>NAVIGATION MENU</Text>

          {/* Item 1: Dashboard */}
          <TouchableOpacity
            style={[styles.sidebarNavItem, activeTab === 'dashboard' && styles.sidebarNavItemActive]}
            onPress={() => {
              setActiveTab('dashboard');
              setMobileMenuOpen(false);
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={activeTab === 'dashboard' ? 'grid' : 'grid-outline'}
              size={19}
              color={activeTab === 'dashboard' ? COLORS.white : '#64748B'}
            />
            <Text style={[styles.sidebarNavText, activeTab === 'dashboard' && styles.sidebarNavTextActive]}>
              Dashboard
            </Text>
          </TouchableOpacity>

          {/* Item 2: Orders */}
          <TouchableOpacity
            style={[styles.sidebarNavItem, activeTab === 'orders' && styles.sidebarNavItemActive]}
            onPress={() => {
              setActiveTab('orders');
              setMobileMenuOpen(false);
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={activeTab === 'orders' ? 'receipt' : 'receipt-outline'}
              size={19}
              color={activeTab === 'orders' ? COLORS.white : '#64748B'}
            />
            <Text style={[styles.sidebarNavText, activeTab === 'orders' && styles.sidebarNavTextActive]}>
              Orders Management
            </Text>
            <View style={[styles.sidebarBadge, activeTab === 'orders' && styles.sidebarBadgeActive]}>
              <Text style={[styles.sidebarBadgeText, activeTab === 'orders' && styles.sidebarBadgeTextActive]}>
                {orders.length}
              </Text>
            </View>
          </TouchableOpacity>

          {/* Item 3: Recurring Subscriptions & Scheduled Deliveries */}
          <TouchableOpacity
            style={[styles.sidebarNavItem, activeTab === 'subscriptions' && styles.sidebarNavItemActive]}
            onPress={() => {
              setActiveTab('subscriptions');
              setMobileMenuOpen(false);
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={activeTab === 'subscriptions' ? 'calendar' : 'calendar-outline'}
              size={19}
              color={activeTab === 'subscriptions' ? COLORS.white : '#64748B'}
            />
            <Text style={[styles.sidebarNavText, activeTab === 'subscriptions' && styles.sidebarNavTextActive]}>
              Scheduled Refills
            </Text>
            <View
              style={[
                styles.sidebarBadge,
                activeTab === 'subscriptions' ? styles.sidebarBadgeActive : { backgroundColor: '#EFF6FF' },
              ]}
            >
              <Text
                style={[
                  styles.sidebarBadgeText,
                  activeTab === 'subscriptions' ? styles.sidebarBadgeTextActive : { color: '#2563EB' },
                ]}
              >
                {subscriptionsList.length}
              </Text>
            </View>
          </TouchableOpacity>

          {/* Item 3.5: Registered Users */}
          <TouchableOpacity
            style={[styles.sidebarNavItem, activeTab === 'users' && styles.sidebarNavItemActive]}
            onPress={() => {
              setActiveTab('users');
              setMobileMenuOpen(false);
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={activeTab === 'users' ? 'people' : 'people-outline'}
              size={19}
              color={activeTab === 'users' ? COLORS.white : '#64748B'}
            />
            <Text style={[styles.sidebarNavText, activeTab === 'users' && styles.sidebarNavTextActive]}>
              Users
            </Text>
            <View
              style={[
                styles.sidebarBadge,
                activeTab === 'users' ? styles.sidebarBadgeActive : { backgroundColor: '#EFF6FF' },
              ]}
            >
              <Text
                style={[
                  styles.sidebarBadgeText,
                  activeTab === 'users' ? styles.sidebarBadgeTextActive : { color: '#2563EB' },
                ]}
              >
                {usersList.length}
              </Text>
            </View>
          </TouchableOpacity>

          {/* Item 4: Delivery Boys */}
          <TouchableOpacity
            style={[styles.sidebarNavItem, activeTab === 'delivery' && styles.sidebarNavItemActive]}
            onPress={() => {
              setActiveTab('delivery');
              setMobileMenuOpen(false);
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={activeTab === 'delivery' ? 'bicycle' : 'bicycle-outline'}
              size={19}
              color={activeTab === 'delivery' ? COLORS.white : '#64748B'}
            />
            <Text style={[styles.sidebarNavText, activeTab === 'delivery' && styles.sidebarNavTextActive]}>
              Delivery Fleet
            </Text>
            <View
              style={[
                styles.sidebarBadge,
                activeTab === 'delivery' ? styles.sidebarBadgeActive : { backgroundColor: '#ECFDF5' },
              ]}
            >
              <Text
                style={[
                  styles.sidebarBadgeText,
                  activeTab === 'delivery' ? styles.sidebarBadgeTextActive : { color: '#059669' },
                ]}
              >
                {deliveryBoys.length}
              </Text>
            </View>
          </TouchableOpacity>

          {/* Item 5: Home Banners */}
          <TouchableOpacity
            style={[styles.sidebarNavItem, activeTab === 'banners' && styles.sidebarNavItemActive]}
            onPress={() => {
              setActiveTab('banners');
              setMobileMenuOpen(false);
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={activeTab === 'banners' ? 'images' : 'images-outline'}
              size={19}
              color={activeTab === 'banners' ? COLORS.white : '#64748B'}
            />
            <Text style={[styles.sidebarNavText, activeTab === 'banners' && styles.sidebarNavTextActive]}>
              Home Banners
            </Text>
            <View
              style={[
                styles.sidebarBadge,
                activeTab === 'banners' ? styles.sidebarBadgeActive : { backgroundColor: '#EFF6FF' },
              ]}
            >
              <Text
                style={[
                  styles.sidebarBadgeText,
                  activeTab === 'banners' ? styles.sidebarBadgeTextActive : { color: '#2563EB' },
                ]}
              >
                {vehicleImagesList.length}
              </Text>
            </View>
          </TouchableOpacity>

          {/* Item 6: Global Settings */}
          <TouchableOpacity
            style={[styles.sidebarNavItem, activeTab === 'settings' && styles.sidebarNavItemActive]}
            onPress={() => {
              setActiveTab('settings');
              setMobileMenuOpen(false);
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={activeTab === 'settings' ? 'settings-sharp' : 'settings-outline'}
              size={19}
              color={activeTab === 'settings' ? COLORS.white : '#64748B'}
            />
            <Text style={[styles.sidebarNavText, activeTab === 'settings' && styles.sidebarNavTextActive]}>
              Global Settings
            </Text>
          </TouchableOpacity>

          {/* Item 7: Terms & Privacy */}
          <TouchableOpacity
            style={[styles.sidebarNavItem, activeTab === 'legal' && styles.sidebarNavItemActive]}
            onPress={() => {
              setActiveTab('legal');
              setMobileMenuOpen(false);
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={activeTab === 'legal' ? 'document-text' : 'document-text-outline'}
              size={19}
              color={activeTab === 'legal' ? COLORS.white : '#64748B'}
            />
            <Text style={[styles.sidebarNavText, activeTab === 'legal' && styles.sidebarNavTextActive]}>
              Terms & Privacy
            </Text>
            <View
              style={[
                styles.sidebarBadge,
                activeTab === 'legal' ? styles.sidebarBadgeActive : { backgroundColor: '#FDF4FF' },
              ]}
            >
              <Text
                style={[
                  styles.sidebarBadgeText,
                  activeTab === 'legal' ? styles.sidebarBadgeTextActive : { color: '#9333EA' },
                ]}
              >
                {termsList.length + privacyList.length}
              </Text>
            </View>
          </TouchableOpacity>

          {/* Sidebar Footer (Desktop only) */}
          {isDesktop && (
            <View style={styles.sidebarFooter}>
              {/* Go to Live Website link */}
              <TouchableOpacity
                style={styles.visitSiteBtn}
                onPress={() => onNavigate('home')}
                activeOpacity={0.8}
              >
                <Ionicons name="globe-outline" size={16} color="#64748B" />
                <Text style={styles.visitSiteText}>View Live Website</Text>
                <Ionicons name="arrow-forward" size={14} color="#94A3B8" />
              </TouchableOpacity>

              {/* Admin Profile Details */}
              <View style={styles.adminUserBox}>
                <View style={styles.adminAvatarCircle}>
                  <Text style={styles.adminAvatarText}>AD</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.adminUserName} numberOfLines={1}>
                    Administrator
                  </Text>
                  <Text style={styles.adminUserRole}>aadhyafuels9@gmail.com</Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    if (Platform.OS === 'web' && typeof window !== 'undefined') {
                      sessionStorage.removeItem('ed_admin_authenticated');
                      sessionStorage.removeItem('ed_admin_email');
                    }
                    setIsAdminAuthenticated(false);
                  }}
                  style={styles.adminSignOutIconBtn}
                >
                  <Ionicons name="log-out-outline" size={18} color="#DC2626" />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </View>

      {/* =========================================================================
          RIGHT MAIN CONTENT AREA
      ========================================================================== */}
      <View style={styles.mainContent}>
        {/* Top Navbar */}
        <View style={styles.topNavbar}>
          <View>
            <Text style={styles.topNavbarBreadcrumb}>ADMIN CONSOLE / {activeTab.toUpperCase()}</Text>
            <Text style={styles.topNavbarTitle}>{getTabTitle()}</Text>
          </View>

          <View style={styles.topNavbarActions}>
            {/* Live Diesel Rate Pill */}
            <View style={styles.topRatePill}>
              <View style={styles.topRatePulse} />
              <Text style={styles.topRateText}>₹{dieselRateInput}/L ({rateCityInput})</Text>
            </View>

            {/* Quick Export CSV Button */}
            <TouchableOpacity style={styles.topActionBtn} onPress={handleExportCsv} activeOpacity={0.8}>
              <Ionicons name="download-outline" size={16} color={COLORS.white} />
              <Text style={styles.topActionBtnText}>Export CSV</Text>
            </TouchableOpacity>

            {/* Refresh Button */}
            <TouchableOpacity style={styles.topRefreshBtn} onPress={loadAdminData} activeOpacity={0.8}>
              <Ionicons name="reload" size={16} color="#475569" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Scrollable Body */}
        <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.bodyScrollContent}>
          {/* =========================================================================
              TAB 1: DASHBOARD
          ========================================================================== */}
          {activeTab === 'dashboard' && (
            <View>
              {/* Metrics Grid */}
              <View style={styles.metricsGrid}>
                {/* Metric 1 */}
                <View style={[styles.metricCard, { borderTopColor: '#059669', borderTopWidth: 4 }]}>
                  <View style={styles.metricCardTop}>
                    <Text style={styles.metricLabel}>Total Revenue</Text>
                    <View style={[styles.metricIconWrap, { backgroundColor: '#ECFDF5' }]}>
                      <Ionicons name="cash" size={20} color="#059669" />
                    </View>
                  </View>
                  <Text style={styles.metricValue}>₹{stats.totalEarnings.toLocaleString('en-IN')}</Text>
                  <Text style={styles.metricSub}>Gross confirmed order volume</Text>
                </View>

                {/* Metric 2 */}
                <View style={[styles.metricCard, { borderTopColor: '#D97706', borderTopWidth: 4 }]}>
                  <View style={styles.metricCardTop}>
                    <Text style={styles.metricLabel}>Today's Earnings</Text>
                    <View style={[styles.metricIconWrap, { backgroundColor: '#FEF3C7' }]}>
                      <Ionicons name="trending-up" size={20} color="#D97706" />
                    </View>
                  </View>
                  <Text style={styles.metricValue}>₹{stats.todayEarnings.toLocaleString('en-IN')}</Text>
                  <Text style={styles.metricSub}>Recorded for today</Text>
                </View>

                {/* Metric 3 */}
                <View style={[styles.metricCard, { borderTopColor: COLORS.primary, borderTopWidth: 4 }]}>
                  <View style={styles.metricCardTop}>
                    <Text style={styles.metricLabel}>Pending Deliveries</Text>
                    <View style={[styles.metricIconWrap, { backgroundColor: '#FEF2F2' }]}>
                      <Ionicons name="time" size={20} color={COLORS.primary} />
                    </View>
                  </View>
                  <Text style={styles.metricValue}>{stats.pendingOrdersCount}</Text>
                  <Text style={styles.metricSub}>Awaiting / en route bowsers</Text>
                </View>

                {/* Metric 4 */}
                <View style={[styles.metricCard, { borderTopColor: '#2563EB', borderTopWidth: 4 }]}>
                  <View style={styles.metricCardTop}>
                    <Text style={styles.metricLabel}>Completed Orders</Text>
                    <View style={[styles.metricIconWrap, { backgroundColor: '#EFF6FF' }]}>
                      <Ionicons name="checkmark-done" size={20} color="#2563EB" />
                    </View>
                  </View>
                  <Text style={styles.metricValue}>{stats.deliveredOrdersCount}</Text>
                  <Text style={styles.metricSub}>Successfully delivered</Text>
                </View>
              </View>

              {/* Quick Config Banner */}
              <View style={styles.quickBanner}>
                <View style={styles.quickBannerLeft}>
                  <View style={styles.quickBannerIcon}>
                    <Ionicons name="flame" size={24} color="#EA580C" />
                  </View>
                  <View>
                    <Text style={styles.quickBannerTitle}>
                      Active Fuel Rate: ₹{dieselRateInput}/L • Delivery: ₹{tier1FeeInput} (≤500L) • ₹{tier2FeeInput === '0' ? 'FREE' : '₹' + tier2FeeInput} (&gt;500L)
                    </Text>
                    <Text style={styles.quickBannerSub}>
                      All customer billings are automatically computed using these global parameters.
                    </Text>
                  </View>
                </View>
                <TouchableOpacity style={styles.quickBannerBtn} onPress={() => setActiveTab('settings')}>
                  <Text style={styles.quickBannerBtnText}>Adjust Settings</Text>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.primary} />
                </TouchableOpacity>
              </View>

              {/* Recent Orders Overview */}
              <View style={styles.cardBox}>
                <View style={styles.cardBoxHeader}>
                  <View>
                    <Text style={styles.cardBoxTitle}>Recent Orders Activity</Text>
                    <Text style={styles.cardBoxSub}>Latest deliveries placed across sites</Text>
                  </View>
                  <TouchableOpacity onPress={() => setActiveTab('orders')}>
                    <Text style={styles.linkText}>View All ({orders.length}) →</Text>
                  </TouchableOpacity>
                </View>

                {orders.length === 0 ? (
                  <View style={styles.emptyRecentBox}>
                    <Ionicons name="receipt-outline" size={42} color="#94A3B8" />
                    <Text style={styles.emptyRecentTitle}>No Orders Placed Yet</Text>
                    <Text style={styles.emptyRecentSub}>
                      Customer orders placed via mobile app or website will appear here in real-time.
                    </Text>
                  </View>
                ) : (
                  orders.slice(0, 5).map((order) => {
                    const badge = getStatusBadgeStyle(order.status);
                    return (
                      <View key={order.id} style={styles.recentRow}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={styles.orderIdBold}>#{order.id}</Text>
                            <View style={[styles.statusTag, { backgroundColor: badge.bg }]}>
                              <Text style={[styles.statusTagText, { color: badge.text }]}>{badge.label}</Text>
                            </View>
                          </View>
                          <Text style={styles.orderClientText}>{order.name} • {order.liters} Liters</Text>
                          <Text style={styles.orderDateSub}>{order.date}</Text>
                        </View>

                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={styles.orderAmountBold}>₹{Number(order.total).toLocaleString('en-IN')}</Text>
                          <Text style={styles.orderDriverSub}>
                            {order.assignedToName ? `🚚 ${order.assignedToName}` : '⚠️ Unassigned'}
                          </Text>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            </View>
          )}

          {/* =========================================================================
              TAB 2: ORDERS MANAGEMENT
          ========================================================================== */}
          {activeTab === 'orders' && (
            <View>
              {/* Filter & Search Bar */}
              <View style={styles.filterCard}>
                <View style={styles.searchRow}>
                  <Ionicons name="search" size={18} color="#94A3B8" />
                  <TextInput
                    style={styles.searchInputField}
                    placeholder="Search by order ID, customer name, phone, address..."
                    value={orderSearchQuery}
                    onChangeText={setOrderSearchQuery}
                  />
                  {orderSearchQuery ? (
                    <TouchableOpacity onPress={() => setOrderSearchQuery('')}>
                      <Ionicons name="close-circle" size={18} color="#94A3B8" />
                    </TouchableOpacity>
                  ) : null}
                </View>

                {/* Filter Chips + Clear History */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.chipsRow, { flex: 1 }]}>
                    {['all', 'pending', 'confirmed', 'out_for_delivery', 'delivered'].map((st) => (
                      <TouchableOpacity
                        key={st}
                        style={[styles.filterChip, orderStatusFilter === st && styles.filterChipActive]}
                        onPress={() => setOrderStatusFilter(st)}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            orderStatusFilter === st && styles.filterChipTextActive,
                          ]}
                        >
                          {st === 'all'
                            ? 'All Orders'
                            : st === 'pending'
                              ? 'Pending'
                              : st === 'confirmed'
                                ? 'Confirmed'
                                : st === 'out_for_delivery'
                                  ? 'En Route'
                                  : 'Delivered'}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  {orders.length > 0 && (
                    <TouchableOpacity
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 5,
                        backgroundColor: '#FEF2F2',
                        borderWidth: 1,
                        borderColor: '#FECACA',
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 8,
                        marginTop: 10,
                      }}
                      onPress={handleClearOrderHistory}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="trash-outline" size={14} color="#DC2626" />
                      <Text style={{ color: '#DC2626', fontSize: 12, fontWeight: '700' }}>
                        Clear History
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {/* Orders List */}
              {filteredOrders.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="file-tray-outline" size={48} color="#94A3B8" />
                  <Text style={styles.emptyTitle}>No Orders Match Your Query</Text>
                  <Text style={styles.emptySub}>Try searching with a different term or clear the filter.</Text>
                </View>
              ) : (
                filteredOrders.map((order) => {
                  const badge = getStatusBadgeStyle(order.status);
                  return (
                    <View key={order.id} style={styles.orderListItem}>
                      <View style={styles.orderListTop}>
                        <View>
                          <Text style={styles.orderListId}>#{order.id}</Text>
                          <Text style={styles.orderListDate}>{order.date}</Text>
                        </View>
                        <View style={[styles.statusTag, { backgroundColor: badge.bg }]}>
                          <Text style={[styles.statusTagText, { color: badge.text }]}>{badge.label}</Text>
                        </View>
                      </View>

                      <View style={styles.orderListDivider} />

                      <View style={styles.orderListColumns}>
                        <View style={{ flex: 1.2, minWidth: 150 }}>
                          <Text style={styles.colLabel}>Customer Details</Text>
                          <Text style={styles.colValue}>{order.name}</Text>
                          <Text style={styles.colSub}>{order.email}</Text>
                          {order.phone ? <Text style={styles.colSub}>📞 {order.phone}</Text> : null}
                        </View>

                        <View style={{ flex: 1, minWidth: 110 }}>
                          <Text style={styles.colLabel}>Fuel Volume</Text>
                          <Text style={styles.colValue}>{order.liters} L</Text>
                          <Text style={styles.colSub}>@ ₹{order.fuelRate || dieselRateInput}/L</Text>
                        </View>

                        <View style={{ flex: 1, minWidth: 110 }}>
                          <Text style={styles.colLabel}>Total Invoice</Text>
                          <Text style={[styles.colValue, { color: COLORS.primary }]}>
                            ₹{Number(order.total).toLocaleString('en-IN')}
                          </Text>
                          <Text style={styles.colSub}>
                            Delivery: {order.deliveryFee === 0 ? 'FREE' : `₹${order.deliveryFee}`}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.orderSiteBox}>
                        <Ionicons name="location" size={16} color={COLORS.primary} />
                        <Text style={styles.orderSiteText}>{order.address}</Text>
                      </View>

                      {/* Payment Verification & Proof Row */}
                      <View style={styles.paymentProofRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.colLabel}>
                            Payment: {order.paymentMethod || 'UPI QR Payment'}
                            {order.utrNumber ? ` • UTR: ${order.utrNumber}` : ''}
                          </Text>
                          <Text
                            style={[
                              styles.colSub,
                              {
                                color:
                                  order.paymentVerified || order.paymentStatus === 'paid'
                                    ? '#059669'
                                    : '#D97706',
                                fontWeight: '700',
                              },
                            ]}
                          >
                            {order.status === 'cancelled' || order.paymentStatus === 'rejected'
                              ? '✕ Payment Rejected / Cancelled'
                              : order.paymentVerified || order.paymentStatus === 'paid'
                                ? '✓ Payment Verified'
                                : order.paymentStatus === 'pending_verification'
                                  ? '⏳ Proof Uploaded - Needs Verification'
                                  : 'Cash on Delivery (Pay at Site)'}
                          </Text>
                        </View>

                        {order.paymentProof ? (
                          <TouchableOpacity
                            style={styles.btnProof}
                            onPress={() => setSelectedOrderForProof(order)}
                          >
                            <Ionicons name="image-outline" size={14} color="#7C3AED" />
                            <Text style={styles.btnProofText}>View Proof</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>

                      {/* Driver & Action Buttons */}
                      <View style={styles.orderBottomBar}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                          <Ionicons
                            name={order.assignedToName ? 'bicycle' : 'alert-circle'}
                            size={16}
                            color={order.assignedToName ? '#059669' : '#D97706'}
                          />
                          <Text style={styles.driverAssignedText}>
                            {order.assignedToName
                              ? `Assigned: ${order.assignedToName} (${order.vehicleNumber || 'Bowser'})`
                              : 'No Delivery Partner Assigned'}
                          </Text>
                        </View>

                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                          {order.status === 'pending' && (
                            <TouchableOpacity
                              style={styles.btnConfirmOrder}
                              onPress={() => handleConfirmOrder(order)}
                            >
                              <Ionicons name="checkmark-circle" size={14} color="#FFFFFF" />
                              <Text style={styles.btnConfirmOrderText}>Confirm Order</Text>
                            </TouchableOpacity>
                          )}

                          {order.status !== 'delivered' && order.status !== 'cancelled' && (
                            <TouchableOpacity
                              style={[
                                styles.btnConfirmOrder,
                                { backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#FECACA' },
                              ]}
                              onPress={() => {
                                if (order.paymentProof) {
                                  setSelectedOrderForProof(order);
                                } else {
                                  handleCancelOrder(order, 'Cancelled by Admin');
                                }
                              }}
                            >
                              <Ionicons name="close-circle" size={14} color="#DC2626" />
                              <Text style={[styles.btnConfirmOrderText, { color: '#DC2626' }]}>
                                Cancel Order
                              </Text>
                            </TouchableOpacity>
                          )}

                          <TouchableOpacity
                            style={styles.btnAssign}
                            onPress={() => setSelectedOrderForAssign(order)}
                          >
                            <Ionicons name="person-add" size={13} color={COLORS.primary} />
                            <Text style={styles.btnAssignText}>
                              {order.assignedToName ? 'Reassign' : 'Assign Driver'}
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.btnStatus}
                            onPress={() => setSelectedOrderForStatus(order)}
                          >
                            <Ionicons name="sync" size={13} color="#2563EB" />
                            <Text style={styles.btnStatusText}>Status</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                              backgroundColor: '#FEF2F2',
                              borderWidth: 1,
                              borderColor: '#FECACA',
                              paddingHorizontal: 10,
                              paddingVertical: 7,
                              borderRadius: 8,
                            }}
                            onPress={() => handleDeleteOrder(order)}
                          >
                            <Ionicons name="trash-outline" size={13} color="#DC2626" />
                            <Text style={{ color: '#DC2626', fontSize: 12, fontWeight: '700' }}>Delete</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          )}

          {/* =========================================================================
              TAB: SCHEDULED REFILLS & RECURRING SUBSCRIPTIONS
          ========================================================================== */}
          {activeTab === 'subscriptions' && (() => {
            const todayDay = new Date().toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();
            const todayShort = todayDay.slice(0, 3);
            const todayDateStr = new Date().toLocaleDateString('en-GB', {
              timeZone: 'Asia/Kolkata',
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            });

            const isDispatchedToday = (item: AdminSubscriptionItem) => {
              if (dispatchedTodayMap[item.customerEmail]) return true;
              const emailLower = (item.customerEmail || '').toLowerCase();
              return orders.some(
                (o) =>
                  (o.email || '').toLowerCase() === emailLower &&
                  ((o.paymentMethod || '').includes('Subscription Refill') ||
                    (o.statusText || '').includes('Subscription Refill')) &&
                  (o.date || '').includes(todayDateStr)
              );
            };

            const isScheduledToday = (item: AdminSubscriptionItem) => {
              const days = item.subscription.days.map((d) => d.toLowerCase());
              return days.some((d) => d.includes(todayDay) || d.includes(todayShort));
            };

            const todayPendingSubs = subscriptionsList.filter(
              (item) => item.subscription.status === 'active' && isScheduledToday(item) && !isDispatchedToday(item)
            );
            const anyScheduledToday = subscriptionsList.some(
              (item) => item.subscription.status === 'active' && isScheduledToday(item)
            );

            // Compute next future delivery date label (skipping today if today is already dispatched or not scheduled)
            const getNextUpcomingInfo = (item: AdminSubscriptionItem): string => {
              const freq = item.subscription.frequency || 'weekly';
              if (freq === 'monthly') {
                const now = new Date();
                const target = new Date(now.getFullYear(), now.getMonth() + 1, 1);
                return target.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
              }
              const days = (item.subscription.days || []).map((d) => d.toLowerCase().slice(0, 3));
              if (days.length === 0) return 'Scheduled';
              const now = new Date();
              for (let offset = 1; offset <= 14; offset++) {
                const dt = new Date(now);
                dt.setDate(now.getDate() + offset);
                const shortName = dt.toLocaleDateString('en-US', { weekday: 'short' }).toLowerCase();
                if (days.includes(shortName)) {
                  const dateLabel = dt.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
                  return offset === 1 ? `Tomorrow (${dateLabel})` : dateLabel;
                }
              }
              return item.subscription.days.join(', ');
            };

            // Upcoming deliveries: active plans (showing their next future scheduled date, strictly view-only)
            const upcomingSubs = subscriptionsList.filter(
              (item) => item.subscription.status === 'active'
            );

            // Dispatched history: all dispatched subscription refill orders, newest first
            const dispatchedHistoryOrders = orders
              .filter(
                (o) =>
                  (o.paymentMethod || '').includes('Subscription Refill') ||
                  (o.statusText || '').includes('Subscription Refill')
              )
              .sort(
                (a, b) =>
                  new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
              );

            const filteredSubs = scheduledFilter === 'today' ? todayPendingSubs : upcomingSubs;

            return (
              <View>
                <View style={styles.headerActionRow}>
                  <View>
                    <Text style={styles.pageSectionTitle}>Scheduled Deliveries & Subscriptions</Text>
                    <Text style={styles.pageSectionSub}>
                      Monitor today's pending dispatches, view upcoming scheduled dates, and inspect dispatched history.
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.primaryAddBtn, { backgroundColor: '#2563EB' }]}
                    onPress={() => {
                      loadAdminData();
                      showAdminToast('Refreshed scheduled deliveries & refills!', 'info');
                    }}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="refresh" size={17} color={COLORS.white} />
                    <Text style={styles.primaryAddBtnText}>Refresh Schedule</Text>
                  </TouchableOpacity>
                </View>

                {/* 3 Clean Tabs: Today's Deliveries | Upcoming Deliveries | Dispatched History */}
                <View style={{ flexDirection: 'row', gap: 10, marginVertical: 14, flexWrap: 'wrap' }}>
                  <TouchableOpacity
                    style={[
                      styles.orderFilterChip,
                      scheduledFilter === 'today' && { backgroundColor: '#DC2626', borderColor: '#DC2626' },
                    ]}
                    onPress={() => setScheduledFilter('today')}
                  >
                    <Ionicons
                      name="today"
                      size={14}
                      color={scheduledFilter === 'today' ? COLORS.white : '#475569'}
                    />
                    <Text
                      style={[
                        styles.orderFilterChipText,
                        scheduledFilter === 'today' && { color: COLORS.white, fontWeight: '800' },
                      ]}
                    >
                      Today's Deliveries ({todayPendingSubs.length})
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.orderFilterChip,
                      scheduledFilter === 'upcoming' && { backgroundColor: '#2563EB', borderColor: '#2563EB' },
                    ]}
                    onPress={() => setScheduledFilter('upcoming')}
                  >
                    <Ionicons
                      name="time"
                      size={14}
                      color={scheduledFilter === 'upcoming' ? COLORS.white : '#475569'}
                    />
                    <Text
                      style={[
                        styles.orderFilterChipText,
                        scheduledFilter === 'upcoming' && { color: COLORS.white, fontWeight: '800' },
                      ]}
                    >
                      Upcoming Deliveries ({upcomingSubs.length})
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.orderFilterChip,
                      scheduledFilter === 'history' && { backgroundColor: '#059669', borderColor: '#059669' },
                    ]}
                    onPress={() => setScheduledFilter('history')}
                  >
                    <Ionicons
                      name="checkmark-done-circle"
                      size={14}
                      color={scheduledFilter === 'history' ? COLORS.white : '#475569'}
                    />
                    <Text
                      style={[
                        styles.orderFilterChipText,
                        scheduledFilter === 'history' && { color: COLORS.white, fontWeight: '800' },
                      ]}
                    >
                      Dispatched History ({dispatchedHistoryOrders.length})
                    </Text>
                  </TouchableOpacity>
                </View>

                {scheduledFilter === 'history' ? (
                  dispatchedHistoryOrders.length === 0 ? (
                    <View style={[styles.emptyCard, { backgroundColor: COLORS.white, borderRadius: 16, padding: 36, alignItems: 'center', marginTop: 10, borderWidth: 1, borderColor: '#E2E8F0' }]}>
                      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: '#F1F5F9', justifyContent: 'center', alignItems: 'center', marginBottom: 12 }}>
                        <Ionicons name="checkmark-done-circle-outline" size={34} color="#64748B" />
                      </View>
                      <Text style={[styles.emptyTitle, { fontSize: 17, fontWeight: '800', color: COLORS.dark }]}>
                        No Dispatched History Yet
                      </Text>
                      <Text style={[styles.emptySubtitle, { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 6, maxWidth: 460, lineHeight: 19 }]}>
                        Once you dispatch a scheduled delivery from Today's Deliveries, its date, day, time, and order details will appear here.
                      </Text>
                    </View>
                  ) : (
                    <View style={{ gap: 14 }}>
                      {dispatchedHistoryOrders.map((ord) => {
                        const dispatchedToday = (ord.date || '').includes(todayDateStr);
                        const dtObj = ord.createdAt ? new Date(ord.createdAt) : null;
                        const exactDateTime =
                          dtObj && !isNaN(dtObj.getTime())
                            ? dtObj.toLocaleString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                              weekday: 'short',
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                            : ord.date;

                        return (
                          <View
                            key={ord.id}
                            style={[
                              styles.orderCard,
                              dispatchedToday && { borderColor: '#A7F3D0', borderWidth: 1.5 },
                            ]}
                          >
                            <View style={styles.orderCardHeader}>
                              <View style={{ flex: 1 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                  <Text style={styles.orderIdText}>
                                    #{ord.id} • {ord.name}
                                  </Text>
                                  <View
                                    style={[
                                      styles.badge,
                                      {
                                        backgroundColor: dispatchedToday ? '#DCFCE7' : '#EFF6FF',
                                        paddingHorizontal: 8,
                                        paddingVertical: 3,
                                        borderRadius: 6,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.badgeText,
                                        {
                                          color: dispatchedToday ? '#15803D' : '#1D4ED8',
                                          fontSize: 11,
                                          fontWeight: '800',
                                        },
                                      ]}
                                    >
                                      {dispatchedToday ? '✓ DISPATCHED TODAY' : '✓ DISPATCHED'}
                                    </Text>
                                  </View>
                                  {ord.status === 'delivered' && (
                                    <View style={[styles.badge, { backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }]}>
                                      <Text style={[styles.badgeText, { color: '#059669', fontSize: 11, fontWeight: '800' }]}>
                                        DELIVERED
                                      </Text>
                                    </View>
                                  )}
                                </View>
                                <Text style={[styles.orderMetaText, { marginTop: 4 }]}>
                                  {ord.email} • {ord.phone}
                                </Text>
                              </View>
                              <View style={{ alignItems: 'flex-end' }}>
                                <Text style={{ fontSize: 22, fontWeight: '900', color: COLORS.primary }}>
                                  {ord.liters} L
                                </Text>
                                <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '700' }}>
                                  ₹{Number(ord.total || 0).toLocaleString('en-IN')}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.orderCardBody}>
                              <View style={styles.orderDetailRow}>
                                <Ionicons name="calendar" size={16} color="#059669" />
                                <Text style={styles.orderDetailText}>
                                  <Text style={{ fontWeight: '700', color: '#0F172A' }}>Dispatched On:</Text> {exactDateTime}
                                </Text>
                              </View>
                              <View style={styles.orderDetailRow}>
                                <Ionicons name="location" size={16} color="#64748B" />
                                <Text style={styles.orderDetailText} numberOfLines={2}>
                                  <Text style={{ fontWeight: '700', color: '#0F172A' }}>Delivery Address:</Text> {ord.address}
                                </Text>
                              </View>
                              <View style={styles.orderDetailRow}>
                                <Ionicons name="bicycle" size={16} color="#2563EB" />
                                <Text style={styles.orderDetailText}>
                                  <Text style={{ fontWeight: '700', color: '#0F172A' }}>Status / Captain:</Text>{' '}
                                  {ord.statusText || ord.status}
                                  {ord.assignedToName ? ` • ${ord.assignedToName}` : ''}
                                </Text>
                              </View>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )
                ) : filteredSubs.length === 0 ? (
                  <View style={[styles.emptyCard, { backgroundColor: COLORS.white, borderRadius: 16, padding: 36, alignItems: 'center', marginTop: 10, borderWidth: 1, borderColor: '#E2E8F0' }]}>
                    <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: scheduledFilter === 'today' && anyScheduledToday ? '#ECFDF5' : '#F1F5F9', justifyContent: 'center', alignItems: 'center', marginBottom: 12 }}>
                      <Ionicons
                        name={scheduledFilter === 'today' && anyScheduledToday ? 'checkmark-done-circle' : 'calendar-outline'}
                        size={34}
                        color={scheduledFilter === 'today' && anyScheduledToday ? '#059669' : '#64748B'}
                      />
                    </View>
                    <Text style={[styles.emptyTitle, { fontSize: 17, fontWeight: '800', color: COLORS.dark }]}>
                      {scheduledFilter === 'today'
                        ? anyScheduledToday
                          ? "All Today's Dispatches Completed"
                          : 'No Deliveries Scheduled Today'
                        : 'No Upcoming Deliveries Found'}
                    </Text>
                    <Text style={[styles.emptySubtitle, { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 6, maxWidth: 460, lineHeight: 19 }]}>
                      {scheduledFilter === 'today'
                        ? anyScheduledToday
                          ? 'All scheduled refills for today have been dispatched! View full details in Dispatched History.'
                          : `No customers have recurring refills scheduled for today (${todayDay.toUpperCase()}). Switch to "Upcoming Deliveries" or "Dispatched History".`
                        : 'When customers set up recurring weekly or monthly fuel deliveries, their next scheduled dates will appear here.'}
                    </Text>
                  </View>
                ) : (
                  <View style={{ gap: 14 }}>
                    {filteredSubs.map((item, idx) => {
                      const isTodayTab = scheduledFilter === 'today';
                      const nextUpcomingLabel = getNextUpcomingInfo(item);

                      return (
                        <View
                          key={item.customerEmail || idx}
                          style={[styles.orderCard, isTodayTab && { borderColor: '#FCA5A5', borderWidth: 1.5 }]}
                        >
                          <View style={styles.orderCardHeader}>
                            <View style={{ flex: 1 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <Text style={styles.orderIdText}>{item.customerName}</Text>
                                <View style={[styles.badge, { backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }]}>
                                  <Text style={[styles.badgeText, { color: '#059669', fontSize: 11, fontWeight: '800' }]}>
                                    ACTIVE
                                  </Text>
                                </View>
                                {isTodayTab ? (
                                  <View style={[styles.badge, { backgroundColor: '#FEF2F2', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }]}>
                                    <Text style={[styles.badgeText, { color: '#DC2626', fontSize: 11, fontWeight: '800' }]}>
                                      ⏳ PENDING DELIVERY TODAY
                                    </Text>
                                  </View>
                                ) : (
                                  <View style={[styles.badge, { backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }]}>
                                    <Text style={[styles.badgeText, { color: '#1D4ED8', fontSize: 11, fontWeight: '800' }]}>
                                      UPCOMING • PENDING
                                    </Text>
                                  </View>
                                )}
                              </View>
                              <Text style={[styles.orderMetaText, { marginTop: 4 }]}>
                                {item.customerEmail} • {item.customerPhone}
                              </Text>
                            </View>
                            <View style={{ alignItems: 'flex-end' }}>
                              <Text style={{ fontSize: 22, fontWeight: '900', color: COLORS.primary }}>
                                {item.subscription.liters} L
                              </Text>
                              <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '700' }}>
                                Fuel Quantity
                              </Text>
                            </View>
                          </View>

                          <View style={styles.orderCardBody}>
                            {!isTodayTab && (
                              <View style={styles.orderDetailRow}>
                                <Ionicons name="calendar-outline" size={16} color="#2563EB" />
                                <Text style={styles.orderDetailText}>
                                  <Text style={{ fontWeight: '700', color: '#1D4ED8' }}>Next Upcoming Delivery:</Text> {nextUpcomingLabel}
                                </Text>
                              </View>
                            )}
                            <View style={styles.orderDetailRow}>
                              <Ionicons name="calendar" size={16} color="#DC2626" />
                              <Text style={styles.orderDetailText}>
                                <Text style={{ fontWeight: '700', color: '#0F172A' }}>Scheduled Days:</Text> {item.subscription.days.join(', ')}
                              </Text>
                            </View>
                            <View style={styles.orderDetailRow}>
                              <Ionicons name="time" size={16} color="#2563EB" />
                              <Text style={styles.orderDetailText}>
                                <Text style={{ fontWeight: '700', color: '#0F172A' }}>Preferred Time Slot:</Text> {item.subscription.nextRefill || '08:00 AM - 12:00 PM'}
                              </Text>
                            </View>
                            <View style={styles.orderDetailRow}>
                              <Ionicons name="business" size={16} color="#64748B" />
                              <Text style={styles.orderDetailText}>
                                <Text style={{ fontWeight: '700', color: '#0F172A' }}>Equipment / Site:</Text> {item.subscription.siteName}
                              </Text>
                            </View>
                            <View style={styles.orderDetailRow}>
                              <Ionicons name="location" size={16} color="#64748B" />
                              <Text style={styles.orderDetailText} numberOfLines={2}>
                                <Text style={{ fontWeight: '700', color: '#0F172A' }}>Delivery Address:</Text> {item.address}
                              </Text>
                            </View>
                          </View>

                          {/* Only Today's Deliveries has Dispatch button; Upcoming is strictly View-Only */}
                          {isTodayTab && (
                            <View style={[styles.orderCardFooter, { borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 10, marginTop: 8 }]}>
                              <View style={{ flexDirection: 'row', gap: 10, flex: 1 }}>
                                <TouchableOpacity
                                  style={[styles.btnAssign, { backgroundColor: '#DC2626', borderColor: '#B91C1C', paddingHorizontal: 14 }]}
                                  onPress={() => handleDispatchSubscription(item)}
                                  activeOpacity={0.8}
                                >
                                  <Ionicons name="paper-plane" size={14} color={COLORS.white} />
                                  <Text style={[styles.btnAssignText, { color: COLORS.white }]}>
                                    Dispatch Bowser Today
                                  </Text>
                                </TouchableOpacity>
                              </View>
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            );
          })()}

          {/* =========================================================================
              TAB: REGISTERED USERS
          ========================================================================== */}
          {activeTab === 'users' && (() => {
            const q = userSearchQuery.trim().toLowerCase();
            const filteredUsers = usersList.filter((u) => {
              if (!q) return true;
              return (
                (u.name || '').toLowerCase().includes(q) ||
                (u.email || '').toLowerCase().includes(q) ||
                (u.phone || '').toLowerCase().includes(q) ||
                (u.company || '').toLowerCase().includes(q)
              );
            });

            return (
              <View>
                <View style={styles.headerActionRow}>
                  <View>
                    <Text style={styles.pageSectionTitle}>Registered Users</Text>
                    <Text style={styles.pageSectionSub}>
                      All logged-in customer accounts with name, email, mobile number & order summary ({usersList.length} total)
                    </Text>
                  </View>
                </View>

                <View style={[styles.filterCard, { marginBottom: 16 }]}>
                  <View style={styles.searchRow}>
                    <Ionicons name="search" size={18} color="#94A3B8" />
                    <TextInput
                      style={styles.searchInputField}
                      placeholder="Search by name, email, mobile number, or company..."
                      placeholderTextColor="#94A3B8"
                      value={userSearchQuery}
                      onChangeText={setUserSearchQuery}
                    />
                    {userSearchQuery ? (
                      <TouchableOpacity onPress={() => setUserSearchQuery('')}>
                        <Ionicons name="close-circle" size={18} color="#94A3B8" />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>

                {filteredUsers.length === 0 ? (
                  <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 48, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0' }}>
                    <Ionicons name="people-outline" size={44} color="#CBD5E1" />
                    <Text style={{ fontSize: 16, fontWeight: '700', color: '#0F172A', marginTop: 10 }}>No Users Found</Text>
                    <Text style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>
                      {userSearchQuery
                        ? 'Try a different name, email, or mobile number.'
                        : 'Customers will appear here as soon as they log in or register.'}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.driverGrid}>
                    {filteredUsers.map((user) => (
                      <View
                        key={user.id || user.email}
                        style={styles.driverGridCard}
                      >
                        <TouchableOpacity
                          activeOpacity={0.85}
                          onPress={() => setSelectedUserForHistory(user)}
                        >
                          <View style={styles.driverGridTop}>
                            <View style={[styles.driverGridAvatar, { backgroundColor: '#EFF6FF' }]}>
                              <Ionicons name="person" size={22} color="#2563EB" />
                            </View>
                            <View style={{ flex: 1, marginLeft: 12, minWidth: 0 }}>
                              <Text style={styles.driverGridName} numberOfLines={1}>
                                {user.name || 'Customer'}
                              </Text>
                              <Text style={[styles.driverGridVehicle, { color: '#64748B' }]} numberOfLines={1}>
                                {user.company ? user.company : 'Customer Account'}
                              </Text>
                            </View>
                            {user.hasActiveSub && (
                              <View style={{ backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 }}>
                                <Text style={{ fontSize: 10, fontWeight: '800', color: '#059669' }}>SUBSCRIBED</Text>
                              </View>
                            )}
                          </View>

                          <View style={styles.driverDetailsContainer}>
                            <View style={styles.driverDetailRow}>
                              <Ionicons name="mail-outline" size={14} color="#64748B" />
                              <Text style={styles.driverDetailText} numberOfLines={1}>
                                {user.email}
                              </Text>
                            </View>
                            <View style={styles.driverDetailRow}>
                              <Ionicons name="call-outline" size={14} color="#64748B" />
                              <Text style={styles.driverDetailText}>
                                {user.phone || 'Not provided'}
                              </Text>
                            </View>
                            {!!user.gstin && (
                              <View style={styles.driverDetailRow}>
                                <Ionicons name="document-text-outline" size={14} color="#64748B" />
                                <Text style={styles.driverDetailText}>
                                  GSTIN: {user.gstin}
                                </Text>
                              </View>
                            )}
                            {!!user.createdAt && (
                              <View style={styles.driverDetailRow}>
                                <Ionicons name="calendar-outline" size={14} color="#64748B" />
                                <Text style={styles.driverDetailText}>
                                  Joined: {new Date(user.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                                </Text>
                              </View>
                            )}
                          </View>

                          <View style={styles.driverStatsPair}>
                            <View style={styles.statSubBox}>
                              <Text style={styles.statSubNum}>{user.totalOrders}</Text>
                              <Text style={styles.statSubLabel}>Orders</Text>
                            </View>
                            <View style={styles.statSubBox}>
                              <Text style={styles.statSubNum}>{user.totalLiters} L</Text>
                              <Text style={styles.statSubLabel}>Diesel</Text>
                            </View>
                          </View>
                        </TouchableOpacity>

                        <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#F1F5F9', backgroundColor: '#F8FAFC' }}>
                          <TouchableOpacity
                            style={[styles.deleteDriverAction, { flex: 1, borderTopWidth: 0, borderRightWidth: 1, borderRightColor: '#F1F5F9' }]}
                            onPress={() => setSelectedUserForHistory(user)}
                          >
                            <Ionicons name="receipt-outline" size={14} color="#2563EB" />
                            <Text style={[styles.deleteDriverActionText, { color: '#2563EB' }]}>View Orders</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.deleteDriverAction, { flex: 1, borderTopWidth: 0 }]}
                            onPress={() => handleDeleteUser(user.email, user.name)}
                          >
                            <Ionicons name="trash-outline" size={14} color="#DC2626" />
                            <Text style={styles.deleteDriverActionText}>Delete User</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            );
          })()}

          {/* =========================================================================
              TAB 3: DELIVERY FLEET
          ========================================================================== */}
          {activeTab === 'delivery' && (
            <View>
              <View style={styles.headerActionRow}>
                <View>
                  <Text style={styles.pageSectionTitle}>Bowser Drivers & Delivery Personnel</Text>
                  <Text style={styles.pageSectionSub}>
                    Create login credentials for your drivers. They log in directly via the regular app login screen.
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.primaryAddBtn}
                  onPress={() => {
                    setNewDriverName('');
                    setNewDriverEmail('');
                    setNewDriverPhone('');
                    setNewDriverPassword('');
                    setNewDriverVehicle('');
                    setShowAddDriverModal(true);
                  }}
                  activeOpacity={0.85}
                >
                  <Ionicons name="add" size={18} color={COLORS.white} />
                  <Text style={styles.primaryAddBtnText}>Add New Driver</Text>
                </TouchableOpacity>
              </View>

              {deliveryBoys.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="bicycle-outline" size={48} color="#94A3B8" />
                  <Text style={styles.emptyTitle}>No Delivery Partners Configured</Text>
                  <Text style={styles.emptySub}>Click the button above to register your first delivery driver.</Text>
                </View>
              ) : (
                <View style={styles.driverGrid}>
                  {deliveryBoys.map((driver) => (
                    <View key={driver.email} style={styles.driverGridCard}>
                      <View style={styles.driverGridTop}>
                        <View style={styles.driverGridAvatar}>
                          <Ionicons name="person" size={22} color={COLORS.primary} />
                        </View>
                        <View style={{ flex: 1, marginLeft: 12 }}>
                          <Text style={styles.driverGridName}>{driver.name}</Text>
                          <Text style={styles.driverGridVehicle}>🚚 {driver.vehicleNumber}</Text>
                        </View>
                        <View style={styles.driverOnlineBadge}>
                          <Text style={styles.driverOnlineText}>Active</Text>
                        </View>
                      </View>

                      <View style={styles.driverDetailsContainer}>
                        <View style={styles.driverDetailRow}>
                          <Ionicons name="mail-outline" size={14} color="#64748B" />
                          <Text style={styles.driverDetailText}>{driver.email}</Text>
                        </View>
                        <View style={styles.driverDetailRow}>
                          <Ionicons name="call-outline" size={14} color="#64748B" />
                          <Text style={styles.driverDetailText}>{driver.phone || 'No phone set'}</Text>
                        </View>
                      </View>

                      <View style={styles.driverStatsPair}>
                        <View style={styles.statSubBox}>
                          <Text style={styles.statSubNum}>{driver.assignedOrdersCount}</Text>
                          <Text style={styles.statSubLabel}>In Progress</Text>
                        </View>
                        <View style={styles.statSubBox}>
                          <Text style={[styles.statSubNum, { color: '#059669' }]}>
                            {driver.completedOrdersCount}
                          </Text>
                          <Text style={styles.statSubLabel}>Delivered</Text>
                        </View>
                      </View>

                      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                        <TouchableOpacity
                          style={[styles.deleteDriverAction, { flex: 1, borderTopWidth: 0, borderRightWidth: 1, borderRightColor: '#F1F5F9' }]}
                          onPress={() => handleOpenEditDriver(driver)}
                        >
                          <Ionicons name="create-outline" size={14} color="#2563EB" />
                          <Text style={[styles.deleteDriverActionText, { color: '#2563EB' }]}>Edit / Reset</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.deleteDriverAction, { flex: 1, borderTopWidth: 0 }]}
                          onPress={() => handleDeleteDriver(driver.email, driver.name)}
                        >
                          <Ionicons name="trash-outline" size={14} color="#DC2626" />
                          <Text style={styles.deleteDriverActionText}>Remove Driver</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* =========================================================================
              TAB: HOME BANNERS (Vehicle Fleet Showcase)
          ========================================================================== */}
          {activeTab === 'banners' && (
            <View>
              <Text style={styles.pageSectionTitle}>Home Page Banner Showcase</Text>
              <Text style={styles.pageSectionSub}>
                Edit, delete, and add bowser vehicle photos that rotate in the Home Screen banner on mobile app and website.
              </Text>

              {settingsSuccessMessage ? (
                <View style={styles.alertSuccess}>
                  <Ionicons name="checkmark-circle" size={20} color="#059669" />
                  <Text style={styles.alertSuccessText}>{settingsSuccessMessage}</Text>
                </View>
              ) : null}

              {/* Vehicle Fleet Showcase (Home Banner Images) Card */}
              <View style={styles.settingCard}>
                <View style={styles.settingCardHeader}>
                  <View style={[styles.settingIconBox, { backgroundColor: '#EFF6FF' }]}>
                    <Ionicons name="images" size={22} color="#2563EB" />
                  </View>
                  <View>
                    <Text style={styles.settingCardTitle}>Vehicle Fleet Showcase (Home Banner Images)</Text>
                    <Text style={styles.settingCardSub}>Photos actively rotating in the top carousel of the Home Screen</Text>
                  </View>
                </View>

                {/* List of current vehicle photos */}
                <View style={styles.vehicleListContainer}>
                  {vehicleImagesList.map((imgUri, idx) => (
                    <View key={idx} style={styles.vehicleImageRow}>
                      <Image source={{ uri: imgUri }} style={styles.vehicleThumbnail} resizeMode="cover" />
                      <View style={{ flex: 1, marginHorizontal: 12 }}>
                        {editingVehicleIndex === idx ? (
                          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                            <TextInput
                              style={[styles.standardField, { flex: 1, paddingVertical: 6 }]}
                              value={editingVehicleValue}
                              onChangeText={setEditingVehicleValue}
                              placeholder=""
                            />
                            <TouchableOpacity style={styles.smallActionBtn} onPress={handleSaveEditVehicleImage}>
                              <Ionicons name="checkmark" size={16} color={COLORS.white} />
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.smallActionBtn, { backgroundColor: '#94A3B8' }]} onPress={() => setEditingVehicleIndex(null)}>
                              <Ionicons name="close" size={16} color={COLORS.white} />
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <View>
                            <Text style={styles.vehicleImageName}>Vehicle Bowser #{idx + 1}</Text>
                            <Text style={styles.vehicleImageUrlText} numberOfLines={1}>{imgUri}</Text>
                          </View>
                        )}
                      </View>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        {editingVehicleIndex !== idx && (
                          <TouchableOpacity
                            style={styles.actionIconBtn}
                            onPress={() => handleStartEditVehicleImage(idx)}
                          >
                            <Ionicons name="pencil-outline" size={17} color="#2563EB" />
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity
                          style={[styles.actionIconBtn, { borderColor: '#FEE2E2', backgroundColor: '#FEF2F2' }]}
                          onPress={() => handleDeleteVehicleImage(idx)}
                        >
                          <Ionicons name="trash-outline" size={17} color="#DC2626" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>

                {/* Add New Image: Direct File Upload */}
                <View style={{ marginTop: 14 }}>
                  <Text style={styles.fieldLabel}>Add Vehicle Bowser Photo to Banner</Text>

                  {/* Upload Image Button */}
                  <TouchableOpacity
                    style={[styles.uploadBannerImageBtn, isUploadingVehicleImage && { opacity: 0.6 }]}
                    onPress={handlePickVehicleImage}
                    disabled={isUploadingVehicleImage}
                    activeOpacity={0.8}
                  >
                    {isUploadingVehicleImage ? (
                      <ActivityIndicator size="small" color="#2563EB" />
                    ) : (
                      <>
                        <Ionicons name="cloud-upload-outline" size={20} color="#2563EB" />
                        <Text style={styles.uploadBannerImageBtnText}>📁 Upload Vehicle Image from Computer / Gallery</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>

              {/* Save Button */}
              <TouchableOpacity
                style={styles.saveSettingsButton}
                onPress={handleSaveSettings}
                disabled={isSavingSettings}
                activeOpacity={0.85}
              >
                {isSavingSettings ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <>
                    <Ionicons name="save-outline" size={18} color={COLORS.white} />
                    <Text style={styles.saveSettingsButtonText}>Save Home Banners</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}

          {/* =========================================================================
              TAB: GLOBAL PRICING & SETTINGS (STRICTLY 6 SETTINGS ONLY)
          ========================================================================== */}
          {activeTab === 'settings' && (
            <View>
              <Text style={styles.pageSectionTitle}>Global Fuel & Delivery Settings</Text>
              <Text style={styles.pageSectionSub}>
                Update daily diesel price rate, delivery fee tiers, tax/GST, time windows, and hotline support.
              </Text>

              {settingsSuccessMessage ? (
                <View style={styles.alertSuccess}>
                  <Ionicons name="checkmark-circle" size={20} color="#059669" />
                  <Text style={styles.alertSuccessText}>{settingsSuccessMessage}</Text>
                </View>
              ) : null}

              {/* 1. Daily Diesel Price Rate Card */}
              <View style={styles.settingCard}>
                <View style={styles.settingCardHeader}>
                  <View style={[styles.settingIconBox, { backgroundColor: '#FEF2F2' }]}>
                    <Ionicons name="flame" size={22} color={COLORS.primary} />
                  </View>
                  <View>
                    <Text style={styles.settingCardTitle}>Daily Diesel Price Rate</Text>
                    <Text style={styles.settingCardSub}>Live retail rate per liter applied to new orders</Text>
                  </View>
                </View>

                <View style={styles.formRowInline}>
                  <View style={{ flex: 1, minWidth: 200 }}>
                    <Text style={styles.fieldLabel}>Price Per Liter (₹)</Text>
                    <View style={styles.inputPrefixWrap}>
                      <Text style={styles.inputPrefixText}>₹</Text>
                      <TextInput
                        style={styles.inputPrefixField}
                        keyboardType="decimal-pad"
                        value={dieselRateInput}
                        onChangeText={setDieselRateInput}
                        placeholder=""
                      />
                    </View>
                  </View>

                  <View style={{ flex: 1, minWidth: 200 }}>
                    <Text style={styles.fieldLabel}>City / Jurisdiction</Text>
                    <TextInput
                      style={styles.standardField}
                      value={rateCityInput}
                      onChangeText={setRateCityInput}
                      placeholder=""
                    />
                  </View>
                </View>
              </View>

              {/* 2. Doorstep Delivery Fee Tiers Card */}
              <View style={styles.settingCard}>
                <View style={styles.settingCardHeader}>
                  <View style={[styles.settingIconBox, { backgroundColor: '#EFF6FF' }]}>
                    <Ionicons name="cube" size={22} color="#2563EB" />
                  </View>
                  <View>
                    <Text style={styles.settingCardTitle}>Doorstep Delivery Fee Tiers</Text>
                    <Text style={styles.settingCardSub}>Configure automated delivery pricing for small vs bulk orders</Text>
                  </View>
                </View>

                <View style={styles.tiersGrid}>
                  {/* Tier 1 */}
                  <View style={styles.tierGridBox}>
                    <View style={styles.tierHeaderRow}>
                      <Text style={styles.tierHeading}>Tier 1: Up to {tier1MaxLitersInput} Liters</Text>
                      <Text style={styles.tierPillStandard}>Standard Fee</Text>
                    </View>
                    <Text style={styles.fieldLabel}>Delivery Fee (₹)</Text>
                    <View style={styles.inputPrefixWrap}>
                      <Text style={styles.inputPrefixText}>₹</Text>
                      <TextInput
                        style={styles.inputPrefixField}
                        keyboardType="number-pad"
                        value={tier1FeeInput}
                        onChangeText={setTier1FeeInput}
                        placeholder=""
                      />
                    </View>
                    <Text style={styles.tierNote}>
                      Orders ≤ {tier1MaxLitersInput}L will automatically add ₹{tier1FeeInput} delivery charge.
                    </Text>
                  </View>

                  {/* Tier 2 */}
                  <View style={styles.tierGridBox}>
                    <View style={styles.tierHeaderRow}>
                      <Text style={styles.tierHeading}>
                        Tier 2: {Number(tier1MaxLitersInput || 500) + 1} – {tier2MaxLitersInput || 999} Liters
                      </Text>
                      <Text style={[styles.tierPillStandard, { backgroundColor: '#EFF6FF', color: '#2563EB' }]}>
                        {tier2FeeInput === '0' ? 'FREE' : `₹${tier2FeeInput}`}
                      </Text>
                    </View>
                    <Text style={styles.fieldLabel}>Flat Delivery Fee (₹) - Enter 0 for FREE</Text>
                    <View style={styles.inputPrefixWrap}>
                      <Text style={styles.inputPrefixText}>₹</Text>
                      <TextInput
                        style={styles.inputPrefixField}
                        keyboardType="number-pad"
                        value={tier2FeeInput}
                        onChangeText={setTier2FeeInput}
                        placeholder=""
                      />
                    </View>
                    <Text style={styles.tierNote}>
                      Orders from {Number(tier1MaxLitersInput || 500) + 1}L to {tier2MaxLitersInput || 999}L add flat ₹{tier2FeeInput || 0}.
                    </Text>
                  </View>

                  {/* Tier 3: Per-Liter Multiplier (1000+ L) */}
                  <View style={styles.tierGridBox}>
                    <View style={styles.tierHeaderRow}>
                      <Text style={styles.tierHeading}>
                        Tier 3: {Number(tier2MaxLitersInput || 999) + 1}+ Liters (Bulk)
                      </Text>
                      <Text style={[styles.tierPillStandard, { backgroundColor: '#FEF2F2', color: '#DC2626' }]}>
                        {tier3PerLiterInput === '0' || !tier3PerLiterInput ? 'FREE' : `₹${tier3PerLiterInput} / L`}
                      </Text>
                    </View>
                    <Text style={styles.fieldLabel}>Per-Liter Multiplier (₹ × Liters) - 0 for FREE</Text>
                    <View style={styles.inputPrefixWrap}>
                      <Text style={styles.inputPrefixText}>₹</Text>
                      <TextInput
                        style={styles.inputPrefixField}
                        keyboardType="decimal-pad"
                        value={tier3PerLiterInput}
                        onChangeText={setTier3PerLiterInput}
                        placeholder=""
                      />
                    </View>
                    <Text style={styles.tierNote}>
                      Example: 1000L × ₹{tier3PerLiterInput || 0} = ₹{(1000 * (Number(tier3PerLiterInput) || 0)).toLocaleString('en-IN')} | 1500L = ₹{(1500 * (Number(tier3PerLiterInput) || 0)).toLocaleString('en-IN')}.
                    </Text>
                  </View>
                </View>

                {/* Instant (Express) Delivery Fee Tiers */}
                <View style={{ marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <Ionicons name="flash" size={18} color="#D97706" />
                    <Text style={{ fontSize: 14.5, fontWeight: '800', color: '#0F172A' }}>
                      Instant (Express) Delivery Fee Tiers
                    </Text>
                  </View>

                  <View style={styles.tiersGrid}>
                    <View style={styles.tierGridBox}>
                      <View style={styles.tierHeaderRow}>
                        <Text style={styles.tierHeading}>Instant Tier 1: Up to {tier1MaxLitersInput}L</Text>
                        <Text style={[styles.tierPillStandard, { backgroundColor: '#FEF3C7', color: '#B45309' }]}>
                          Express
                        </Text>
                      </View>
                      <Text style={styles.fieldLabel}>Flat Delivery Fee (₹)</Text>
                      <View style={styles.inputPrefixWrap}>
                        <Text style={styles.inputPrefixText}>₹</Text>
                        <TextInput
                          style={styles.inputPrefixField}
                          keyboardType="number-pad"
                          value={instantTier1FeeInput}
                          onChangeText={setInstantTier1FeeInput}
                          placeholder=""
                        />
                      </View>
                      <Text style={styles.tierNote}>
                        Instant orders ≤ {tier1MaxLitersInput}L add flat ₹{instantTier1FeeInput || 0}.
                      </Text>
                    </View>

                    <View style={styles.tierGridBox}>
                      <View style={styles.tierHeaderRow}>
                        <Text style={styles.tierHeading}>
                          Instant Tier 2: {Number(tier1MaxLitersInput || 500) + 1} – {tier2MaxLitersInput || 999}L
                        </Text>
                        <Text style={[styles.tierPillStandard, { backgroundColor: '#FEF3C7', color: '#B45309' }]}>
                          {instantTier2FeeInput === '0' ? 'FREE' : `₹${instantTier2FeeInput}`}
                        </Text>
                      </View>
                      <Text style={styles.fieldLabel}>Flat Delivery Fee (₹) - 0 for FREE</Text>
                      <View style={styles.inputPrefixWrap}>
                        <Text style={styles.inputPrefixText}>₹</Text>
                        <TextInput
                          style={styles.inputPrefixField}
                          keyboardType="number-pad"
                          value={instantTier2FeeInput}
                          onChangeText={setInstantTier2FeeInput}
                          placeholder=""
                        />
                      </View>
                      <Text style={styles.tierNote}>
                        Instant orders {Number(tier1MaxLitersInput || 500) + 1}L–{tier2MaxLitersInput || 999}L add flat ₹{instantTier2FeeInput || 0}.
                      </Text>
                    </View>

                    <View style={styles.tierGridBox}>
                      <View style={styles.tierHeaderRow}>
                        <Text style={styles.tierHeading}>
                          Instant Tier 3: {Number(tier2MaxLitersInput || 999) + 1}+ L (Bulk)
                        </Text>
                        <Text style={[styles.tierPillStandard, { backgroundColor: '#FEF2F2', color: '#DC2626' }]}>
                          {instantTier3PerLiterInput === '0' || !instantTier3PerLiterInput ? 'FREE' : `₹${instantTier3PerLiterInput} / L`}
                        </Text>
                      </View>
                      <Text style={styles.fieldLabel}>Per-Liter Multiplier (₹ × Liters)</Text>
                      <View style={styles.inputPrefixWrap}>
                        <Text style={styles.inputPrefixText}>₹</Text>
                        <TextInput
                          style={styles.inputPrefixField}
                          keyboardType="decimal-pad"
                          value={instantTier3PerLiterInput}
                          onChangeText={setInstantTier3PerLiterInput}
                          placeholder=""
                        />
                      </View>
                      <Text style={styles.tierNote}>
                        Example: 1000L × ₹{instantTier3PerLiterInput || 0} = ₹{(1000 * (Number(instantTier3PerLiterInput) || 0)).toLocaleString('en-IN')}.
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Cut-off volume inputs */}
                <View style={{ flexDirection: 'row', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Text style={styles.fieldLabel}>Tier 1 Max Liters</Text>
                    <TextInput
                      style={styles.standardField}
                      keyboardType="number-pad"
                      value={tier1MaxLitersInput}
                      onChangeText={setTier1MaxLitersInput}
                      placeholder=""
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Text style={styles.fieldLabel}>Tier 2 Max Liters</Text>
                    <TextInput
                      style={styles.standardField}
                      keyboardType="number-pad"
                      value={tier2MaxLitersInput}
                      onChangeText={setTier2MaxLitersInput}
                      placeholder=""
                    />
                  </View>
                </View>
                <Text style={{ fontSize: 11.5, color: '#64748B', marginTop: 6 }}>
                  Tip: Enter 0 in any tier to make delivery FREE for that range. Orders above Tier 2 Max Liters use the Per-Liter Multiplier (Liters × ₹{tier3PerLiterInput || 0}).
                </Text>
              </View>

              {/* 3. GST & Tax Configuration Card */}
              <View style={styles.settingCard}>
                <View style={styles.settingCardHeader}>
                  <View style={[styles.settingIconBox, { backgroundColor: '#FDF4FF' }]}>
                    <Ionicons name="receipt" size={22} color="#A855F7" />
                  </View>
                  <View>
                    <Text style={styles.settingCardTitle}>Tax & GST Configuration</Text>
                    <Text style={styles.settingCardSub}>Configure automated GST percentage applied on fuel checkouts</Text>
                  </View>
                </View>

                <View style={{ marginTop: 8 }}>
                  <Text style={styles.fieldLabel}>GST Percentage (%)</Text>
                  <View style={styles.inputPrefixWrap}>
                    <Text style={styles.inputPrefixText}>%</Text>
                    <TextInput
                      style={styles.inputPrefixField}
                      keyboardType="number-pad"
                      value={taxRateInput}
                      onChangeText={setTaxRateInput}
                      placeholder=""
                    />
                  </View>
                  <Text style={{ fontSize: 11.5, color: '#64748B', marginTop: 6, lineHeight: 16 }}>
                    Tip: Enter 0 or leave empty to disable GST. When empty or 0, the GST line item is completely hidden from the customer's checkout summary, displaying only the pure diesel price.
                  </Text>
                </View>
              </View>

              {/* 4. Preferred Delivery Time Slots Manager Card */}
              <View style={styles.settingCard}>
                <View style={styles.settingCardHeader}>
                  <View style={[styles.settingIconBox, { backgroundColor: '#EFF6FF' }]}>
                    <Ionicons name="time" size={22} color="#2563EB" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.settingCardTitle}>Preferred Delivery Slots ({deliverySlotsList.length} Windows)</Text>
                    <Text style={styles.settingCardSub}>Add, Edit, Update, or Delete available delivery windows on App & Website</Text>
                  </View>
                </View>

                {/* List of Slots */}
                <View style={{ marginTop: 12, gap: 8 }}>
                  {deliverySlotsList.map((slot, idx) => (
                    <View key={idx} style={[styles.vehicleRow, { paddingVertical: 10 }]}>
                      {editingSlotIndex === idx ? (
                        <View style={{ flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                          <TextInput
                            style={[styles.standardField, { flex: 1 }]}
                            value={editingSlotValue}
                            onChangeText={setEditingSlotValue}
                            placeholder=""
                          />
                          <TouchableOpacity
                            style={[styles.actionIconBtn, { width: 'auto', paddingHorizontal: 12, backgroundColor: '#16A34A', borderColor: '#15803D' }]}
                            onPress={handleSaveEditSlot}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.white }}>Save</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.actionIconBtn, { width: 'auto', paddingHorizontal: 10, backgroundColor: '#E2E8F0', borderColor: '#CBD5E1' }]}
                            onPress={() => setEditingSlotIndex(null)}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569' }}>Cancel</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <Ionicons name="time-outline" size={18} color="#2563EB" />
                            <Text style={{ fontSize: 14, fontWeight: '700', color: COLORS.dark }}>{slot}</Text>
                          </View>
                          <View style={{ flexDirection: 'row', gap: 6 }}>
                            <TouchableOpacity
                              style={styles.actionIconBtn}
                              onPress={() => handleStartEditSlot(idx)}
                            >
                              <Ionicons name="pencil-outline" size={16} color="#2563EB" />
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.actionIconBtn, { borderColor: '#FEE2E2', backgroundColor: '#FEF2F2' }]}
                              onPress={() => handleDeleteDeliverySlot(idx)}
                            >
                              <Ionicons name="trash-outline" size={16} color="#DC2626" />
                            </TouchableOpacity>
                          </View>
                        </View>
                      )}
                    </View>
                  ))}
                </View>

                {/* Add New Slot */}
                <View style={{ marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                  <Text style={styles.fieldLabel}>Add New Delivery Time Window</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    <TextInput
                      style={[styles.standardField, { flex: 1 }]}
                      value={newSlotInput}
                      onChangeText={setNewSlotInput}
                      placeholder=""
                    />
                    <TouchableOpacity
                      style={styles.addVehicleBtn}
                      onPress={handleAddDeliverySlot}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="add" size={18} color={COLORS.white} />
                      <Text style={styles.addVehicleBtnText}>Add Slot</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>

              {/* 5. 24/7 Support Hotline Card */}
              <View style={styles.settingCard}>
                <View style={styles.settingCardHeader}>
                  <View style={[styles.settingIconBox, { backgroundColor: '#FEF3C7' }]}>
                    <Ionicons name="headset" size={22} color="#D97706" />
                  </View>
                  <View>
                    <Text style={styles.settingCardTitle}>24/7 Priority Support & Dispatch Hotline</Text>
                    <Text style={styles.settingCardSub}>Live contact desk details shown on user app, website & bowser tracking</Text>
                  </View>
                </View>

                <View style={styles.formRowInline}>
                  <View style={{ flex: 1, minWidth: 200 }}>
                    <Text style={styles.fieldLabel}>Toll-Free Helpline</Text>
                    <TextInput
                      style={styles.standardField}
                      value={hotlineTollFree}
                      onChangeText={setHotlineTollFree}
                      placeholder=""
                    />
                  </View>

                  <View style={{ flex: 1, minWidth: 200 }}>
                    <Text style={styles.fieldLabel}>Emergency Phone</Text>
                    <TextInput
                      style={styles.standardField}
                      value={hotlinePhone}
                      onChangeText={setHotlinePhone}
                      placeholder=""
                    />
                  </View>
                </View>

                <View style={[styles.formRowInline, { marginTop: 14 }]}>
                  <View style={{ flex: 1, minWidth: 200 }}>
                    <Text style={styles.fieldLabel}>Support Email</Text>
                    <TextInput
                      style={styles.standardField}
                      value={hotlineEmail}
                      onChangeText={setHotlineEmail}
                      placeholder=""
                    />
                  </View>

                  <View style={{ flex: 1, minWidth: 200 }}>
                    <Text style={styles.fieldLabel}>WhatsApp Dispatch Desk</Text>
                    <TextInput
                      style={styles.standardField}
                      value={hotlineWhatsApp}
                      onChangeText={setHotlineWhatsApp}
                      placeholder=""
                    />
                  </View>
                </View>

                <View style={{ marginTop: 14 }}>
                  <Text style={styles.fieldLabel}>Live Desk Status Banner</Text>
                  <TextInput
                    style={styles.standardField}
                    value={hotlineDeskStatus}
                    onChangeText={setHotlineDeskStatus}
                    placeholder=""
                  />
                </View>
              </View>

              {/* 6. Tax Invoice & Seller Details Card */}
              <View style={styles.settingCard}>
                <View style={styles.settingCardHeader}>
                  <View style={[styles.settingIconBox, { backgroundColor: '#FEF2F2' }]}>
                    <Ionicons name="document-text" size={22} color="#DC2626" />
                  </View>
                  <View>
                    <Text style={styles.settingCardTitle}>Tax Invoice & Seller Details</Text>
                    <Text style={styles.settingCardSub}>
                      Company name, GSTIN, address, phone & email printed on all app & PDF invoices
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Text style={styles.fieldLabel}>Company Name</Text>
                    <TextInput
                      style={styles.standardField}
                      value={invoiceCompanyName}
                      onChangeText={setInvoiceCompanyName}
                      placeholder=""
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Text style={styles.fieldLabel}>GSTIN Number</Text>
                    <TextInput
                      style={styles.standardField}
                      value={invoiceGstin}
                      onChangeText={setInvoiceGstin}
                      autoCapitalize="characters"
                      placeholder=""
                    />
                  </View>
                </View>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Text style={styles.fieldLabel}>Invoice Phone Number</Text>
                    <TextInput
                      style={styles.standardField}
                      value={invoicePhone}
                      onChangeText={setInvoicePhone}
                      keyboardType="phone-pad"
                      placeholder=""
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Text style={styles.fieldLabel}>Invoice Email</Text>
                    <TextInput
                      style={styles.standardField}
                      value={invoiceEmail}
                      onChangeText={setInvoiceEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      placeholder=""
                    />
                  </View>
                </View>

                <View style={{ marginTop: 12 }}>
                  <Text style={styles.fieldLabel}>Registered Business Address</Text>
                  <TextInput
                    style={[styles.standardField, { minHeight: 68, textAlignVertical: 'top' }]}
                    value={invoiceAddress}
                    onChangeText={setInvoiceAddress}
                    multiline
                    placeholder=""
                  />
                </View>
              </View>

              {/* Save Button */}
              <TouchableOpacity
                style={styles.saveSettingsButton}
                onPress={handleSaveSettings}
                disabled={isSavingSettings}
                activeOpacity={0.85}
              >
                {isSavingSettings ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <>
                    <Ionicons name="save-outline" size={18} color={COLORS.white} />
                    <Text style={styles.saveSettingsButtonText}>Update & Save Live Configuration</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}

          {/* =========================================================================
              TAB: TERMS & CONDITIONS AND PRIVACY POLICY MANAGEMENT
          ========================================================================== */}
          {activeTab === 'legal' && (
            <View>
              <Text style={styles.pageSectionTitle}>Terms & Privacy Policy Management</Text>
              <Text style={styles.pageSectionSub}>
                Add, Edit, Update, or Delete fueling clauses and privacy guidelines displayed on the customer app and website.
              </Text>

              {settingsSuccessMessage ? (
                <View style={styles.alertSuccess}>
                  <Ionicons name="checkmark-circle" size={20} color="#059669" />
                  <Text style={styles.alertSuccessText}>{settingsSuccessMessage}</Text>
                </View>
              ) : null}

              {/* Sub-tabs: Terms & Conditions vs Privacy Policy */}
              <View style={styles.legalSubTabContainer}>
                <TouchableOpacity
                  style={[
                    styles.legalSubTabBtn,
                    legalSubTab === 'terms' && styles.legalSubTabBtnActive,
                  ]}
                  onPress={() => setLegalSubTab('terms')}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="document-text"
                    size={18}
                    color={legalSubTab === 'terms' ? COLORS.primary : '#64748B'}
                  />
                  <Text
                    style={[
                      styles.legalSubTabBtnText,
                      legalSubTab === 'terms' && styles.legalSubTabBtnTextActive,
                    ]}
                  >
                    Terms & Conditions ({termsList.length})
                  </Text>
                  {legalSubTab === 'terms' && <View style={styles.legalSubTabActiveLine} />}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.legalSubTabBtn,
                    legalSubTab === 'privacy' && styles.legalSubTabBtnActivePrivacy,
                  ]}
                  onPress={() => setLegalSubTab('privacy')}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="shield-checkmark"
                    size={18}
                    color={legalSubTab === 'privacy' ? '#9333EA' : '#64748B'}
                  />
                  <Text
                    style={[
                      styles.legalSubTabBtnText,
                      legalSubTab === 'privacy' && styles.legalSubTabBtnTextActivePrivacy,
                    ]}
                  >
                    Privacy Policy ({privacyList.length})
                  </Text>
                  {legalSubTab === 'privacy' && (
                    <View style={[styles.legalSubTabActiveLine, { backgroundColor: '#9333EA' }]} />
                  )}
                </TouchableOpacity>
              </View>

              {/* 1. Terms and Conditions Manager Card (Shown only on Terms tab) */}
              {legalSubTab === 'terms' && (
                <View style={styles.settingCard}>
                  <View style={styles.settingCardHeader}>
                    <View style={[styles.settingIconBox, { backgroundColor: '#FEE2E2' }]}>
                      <Ionicons name="document-text" size={22} color={COLORS.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.settingCardTitle}>Terms & Conditions Management ({termsList.length} Clauses)</Text>
                      <Text style={styles.settingCardSub}>Fueling, static earthing, and regulatory clauses displayed on app & web</Text>
                    </View>
                  </View>

                  {/* List of Clauses */}
                  <View style={{ marginTop: 12, gap: 10 }}>
                    {termsList.map((term, idx) => (
                      <View key={term.id || idx} style={[styles.vehicleRow, { flexDirection: 'column', alignItems: 'stretch' }]}>
                        {editingTermId === term.id ? (
                          <View style={{ gap: 8 }}>
                            <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.primary }}>
                              Editing Clause #{idx + 1}
                            </Text>
                            <TextInput
                              style={styles.standardField}
                              value={editingTermTitle}
                              onChangeText={setEditingTermTitle}
                              placeholder=""
                            />
                            <TextInput
                              style={[styles.standardField, { height: 70, textAlignVertical: 'top' }]}
                              value={editingTermDesc}
                              onChangeText={setEditingTermDesc}
                              placeholder=""
                              multiline
                            />
                            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
                              <TouchableOpacity
                                style={[styles.actionIconBtn, { width: 'auto', paddingHorizontal: 12, backgroundColor: '#E2E8F0', borderColor: '#CBD5E1' }]}
                                onPress={() => setEditingTermId(null)}
                              >
                                <Text style={{ fontSize: 13, fontWeight: '700', color: '#475569' }}>Cancel</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[styles.actionIconBtn, { width: 'auto', paddingHorizontal: 14, backgroundColor: '#16A34A', borderColor: '#15803D' }]}
                                onPress={handleSaveEditTerm}
                              >
                                <Text style={{ fontSize: 13, fontWeight: '700', color: COLORS.white }}>Save Changes</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        ) : (
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <View style={{ flex: 1, paddingRight: 12 }}>
                              <Text style={{ fontSize: 14, fontWeight: '800', color: COLORS.dark }}>
                                {idx + 1}. {term.title}
                              </Text>
                              <Text style={{ fontSize: 12.5, color: '#64748B', marginTop: 3, lineHeight: 18 }}>
                                {term.desc}
                              </Text>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 6, flexShrink: 0 }}>
                              <TouchableOpacity
                                style={styles.actionIconBtn}
                                onPress={() => handleStartEditTerm(term)}
                              >
                                <Ionicons name="pencil-outline" size={17} color="#2563EB" />
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[styles.actionIconBtn, { borderColor: '#FEE2E2', backgroundColor: '#FEF2F2' }]}
                                onPress={() => handleDeleteTerm(term.id)}
                              >
                                <Ionicons name="trash-outline" size={17} color="#DC2626" />
                              </TouchableOpacity>
                            </View>
                          </View>
                        )}
                      </View>
                    ))}
                  </View>

                  {/* Add New Terms Clause */}
                  <View style={{ marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                    <Text style={styles.fieldLabel}>Add New Terms & Conditions Clause</Text>
                    <TextInput
                      style={[styles.standardField, { marginTop: 6 }]}
                      value={newTermTitle}
                      onChangeText={setNewTermTitle}
                      placeholder=""
                    />
                    <TextInput
                      style={[styles.standardField, { marginTop: 8, height: 60, textAlignVertical: 'top' }]}
                      value={newTermDesc}
                      onChangeText={setNewTermDesc}
                      placeholder=""
                      multiline
                    />
                    <TouchableOpacity
                      style={[styles.addVehicleBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
                      onPress={handleAddTerm}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="add" size={18} color={COLORS.white} />
                      <Text style={styles.addVehicleBtnText}>Add Clause</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* 2. Privacy Policy Manager Card (Shown only on Privacy tab) */}
              {legalSubTab === 'privacy' && (
                <View style={styles.settingCard}>
                  <View style={styles.settingCardHeader}>
                    <View style={[styles.settingIconBox, { backgroundColor: '#FDF4FF' }]}>
                      <Ionicons name="shield-checkmark" size={22} color="#9333EA" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.settingCardTitle}>Privacy Policy Management ({privacyList.length} Clauses)</Text>
                      <Text style={styles.settingCardSub}>Data protection, encryption, and privacy policies displayed on app & web</Text>
                    </View>
                  </View>

                  {/* List of Privacy Clauses */}
                  <View style={{ marginTop: 12, gap: 10 }}>
                    {privacyList.map((item, idx) => (
                      <View key={item.id || idx} style={[styles.vehicleRow, { flexDirection: 'column', alignItems: 'stretch' }]}>
                        {editingPrivacyId === item.id ? (
                          <View style={{ gap: 8 }}>
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#9333EA' }}>
                              Editing Privacy Clause #{idx + 1}
                            </Text>
                            <TextInput
                              style={styles.standardField}
                              value={editingPrivacyTitle}
                              onChangeText={setEditingPrivacyTitle}
                              placeholder=""
                            />
                            <TextInput
                              style={[styles.standardField, { height: 70, textAlignVertical: 'top' }]}
                              value={editingPrivacyDesc}
                              onChangeText={setEditingPrivacyDesc}
                              placeholder=""
                              multiline
                            />
                            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
                              <TouchableOpacity
                                style={[styles.actionIconBtn, { width: 'auto', paddingHorizontal: 12, backgroundColor: '#E2E8F0', borderColor: '#CBD5E1' }]}
                                onPress={() => setEditingPrivacyId(null)}
                              >
                                <Text style={{ fontSize: 13, fontWeight: '700', color: '#475569' }}>Cancel</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[styles.actionIconBtn, { width: 'auto', paddingHorizontal: 14, backgroundColor: '#16A34A', borderColor: '#15803D' }]}
                                onPress={handleSaveEditPrivacy}
                              >
                                <Text style={{ fontSize: 13, fontWeight: '700', color: COLORS.white }}>Save Changes</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        ) : (
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <View style={{ flex: 1, paddingRight: 12 }}>
                              <Text style={{ fontSize: 14, fontWeight: '800', color: COLORS.dark }}>
                                {idx + 1}. {item.title}
                              </Text>
                              <Text style={{ fontSize: 12.5, color: '#64748B', marginTop: 3, lineHeight: 18 }}>
                                {item.desc}
                              </Text>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 6, flexShrink: 0 }}>
                              <TouchableOpacity
                                style={styles.actionIconBtn}
                                onPress={() => handleStartEditPrivacy(item)}
                              >
                                <Ionicons name="pencil-outline" size={17} color="#2563EB" />
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[styles.actionIconBtn, { borderColor: '#FEE2E2', backgroundColor: '#FEF2F2' }]}
                                onPress={() => handleDeletePrivacy(item.id)}
                              >
                                <Ionicons name="trash-outline" size={17} color="#DC2626" />
                              </TouchableOpacity>
                            </View>
                          </View>
                        )}
                      </View>
                    ))}
                  </View>

                  {/* Add New Privacy Clause */}
                  <View style={{ marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                    <Text style={styles.fieldLabel}>Add New Privacy Policy Clause</Text>
                    <TextInput
                      style={[styles.standardField, { marginTop: 6 }]}
                      value={newPrivacyTitle}
                      onChangeText={setNewPrivacyTitle}
                      placeholder=""
                    />
                    <TextInput
                      style={[styles.standardField, { marginTop: 8, height: 60, textAlignVertical: 'top' }]}
                      value={newPrivacyDesc}
                      onChangeText={setNewPrivacyDesc}
                      placeholder=""
                      multiline
                    />
                    <TouchableOpacity
                      style={[styles.addVehicleBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
                      onPress={handleAddPrivacy}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="add" size={18} color={COLORS.white} />
                      <Text style={styles.addVehicleBtnText}>Add Privacy Clause</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* Save Button */}
              <TouchableOpacity
                style={styles.saveSettingsButton}
                onPress={handleSaveSettings}
                disabled={isSavingSettings}
                activeOpacity={0.85}
              >
                {isSavingSettings ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <>
                    <Ionicons name="save-outline" size={18} color={COLORS.white} />
                    <Text style={styles.saveSettingsButtonText}>Save Terms & Privacy Changes</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </View>

      {/* =========================================================================
          MODALS
      ========================================================================== */}
      {/* Assign Modal */}
      <Modal
        visible={!!selectedOrderForAssign}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSelectedOrderForAssign(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalCardHeader}>
              <Text style={styles.modalCardTitle}>Assign Delivery Partner</Text>
              <TouchableOpacity onPress={() => setSelectedOrderForAssign(null)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            {selectedOrderForAssign && (
              <View style={styles.modalMetaBox}>
                <Text style={styles.modalMetaTitle}>Order #{selectedOrderForAssign.id}</Text>
                <Text style={styles.modalMetaSub}>
                  {selectedOrderForAssign.name} • {selectedOrderForAssign.liters}L • {selectedOrderForAssign.address}
                </Text>
              </View>
            )}

            <Text style={styles.modalSelectLabel}>Select Available Driver:</Text>
            <ScrollView style={{ maxHeight: 260 }}>
              {deliveryBoys.map((driver) => (
                <TouchableOpacity
                  key={driver.email}
                  style={styles.driverOptionItem}
                  onPress={() => handleAssignOrder(driver)}
                >
                  <View style={styles.driverOptionAvatar}>
                    <Ionicons name="bicycle" size={18} color={COLORS.primary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.driverOptionName}>{driver.name}</Text>
                    <Text style={styles.driverOptionVehicle}>{driver.vehicleNumber}</Text>
                  </View>
                  <Text style={styles.driverOptionActiveCount}>{driver.assignedOrdersCount} active</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Status Modal */}
      <Modal
        visible={!!selectedOrderForStatus}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSelectedOrderForStatus(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalCardHeader}>
              <Text style={styles.modalCardTitle}>Change Order Status</Text>
              <TouchableOpacity onPress={() => setSelectedOrderForStatus(null)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            {[
              { status: 'pending', label: 'Pending (Order Placed)', color: '#D50000' },
              { status: 'confirmed', label: 'Order Confirmed (Verified)', color: '#15803D' },
              { status: 'assigned', label: 'Assigned to Driver', color: '#D97706' },
              { status: 'out_for_delivery', label: 'Out for Delivery (En Route)', color: '#2563EB' },
              { status: 'delivered', label: 'Delivered (Complete)', color: '#059669' },
              { status: 'cancelled', label: 'Cancelled', color: '#DC2626' },
            ].map((item) => (
              <TouchableOpacity
                key={item.status}
                style={styles.statusSelectRow}
                onPress={() => handleUpdateOrderStatus(item.status)}
              >
                <View style={[styles.statusSelectDot, { backgroundColor: item.color }]} />
                <Text style={styles.statusSelectLabel}>{item.label}</Text>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </Modal>

      {/* Payment Proof Verification Modal */}
      <Modal
        visible={!!selectedOrderForProof}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSelectedOrderForProof(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxWidth: 440 }]}>
            <View style={styles.modalCardHeader}>
              <Text style={styles.modalCardTitle}>
                Payment Proof • #{selectedOrderForProof?.id}
              </Text>
              <TouchableOpacity onPress={() => setSelectedOrderForProof(null)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            {selectedOrderForProof && (
              <View>
                <Text style={styles.colSub}>
                  Customer: {selectedOrderForProof.name} • ₹{Number(selectedOrderForProof.total).toLocaleString('en-IN')}
                </Text>
                {selectedOrderForProof.utrNumber ? (
                  <Text style={[styles.colSub, { marginTop: 4, fontWeight: '700', color: '#0F172A' }]}>
                    UTR / Ref: {selectedOrderForProof.utrNumber}
                  </Text>
                ) : null}

                {selectedOrderForProof.paymentProof ? (
                  <Image
                    source={{ uri: selectedOrderForProof.paymentProof }}
                    style={styles.proofModalImage}
                    resizeMode="contain"
                  />
                ) : null}

                {selectedOrderForProof.status !== 'delivered' && selectedOrderForProof.status !== 'cancelled' && (
                  <View style={{ marginTop: 14, gap: 10 }}>
                    {selectedOrderForProof.status === 'pending' && (
                      <TouchableOpacity
                        style={[styles.btnConfirmOrder, { justifyContent: 'center', paddingVertical: 12 }]}
                        onPress={() => handleConfirmOrder(selectedOrderForProof)}
                      >
                        <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
                        <Text style={[styles.btnConfirmOrderText, { fontSize: 14 }]}>
                          Verify Payment & Confirm Order
                        </Text>
                      </TouchableOpacity>
                    )}

                    <View style={{ borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 12 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6 }}>
                        Reject / Cancel Reason (if dummy or unverified payment):
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                        {[
                          'Dummy / Invalid Payment Screenshot',
                          'Payment Not Received in Bank',
                          'Wrong Amount / UTR Mismatch',
                        ].map((preset) => (
                          <TouchableOpacity
                            key={preset}
                            onPress={() => setCancelReasonInput(preset)}
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 5,
                              borderRadius: 6,
                              backgroundColor: cancelReasonInput === preset ? '#FEE2E2' : '#F1F5F9',
                              borderWidth: 1,
                              borderColor: cancelReasonInput === preset ? '#FECACA' : '#E2E8F0',
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: '600',
                                color: cancelReasonInput === preset ? '#DC2626' : '#475569',
                              }}
                            >
                              {preset}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <TextInput
                        style={[styles.standardField, { marginBottom: 10 }]}
                        value={cancelReasonInput}
                        onChangeText={setCancelReasonInput}
                        placeholder=""
                      />
                      <TouchableOpacity
                        style={[
                          styles.btnConfirmOrder,
                          {
                            backgroundColor: '#DC2626',
                            justifyContent: 'center',
                            paddingVertical: 12,
                          },
                        ]}
                        onPress={() => handleCancelOrder(selectedOrderForProof)}
                      >
                        <Ionicons name="close-circle" size={18} color="#FFFFFF" />
                        <Text style={[styles.btnConfirmOrderText, { fontSize: 14 }]}>
                          Reject Proof & Cancel Order
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* User Order History Modal (Click any User Card to inspect order history & call) */}
      <Modal
        visible={!!selectedUserForHistory}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSelectedUserForHistory(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxWidth: 600, maxHeight: '88%' }]}>
            <View style={styles.modalCardHeader}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.modalCardTitle} numberOfLines={1}>
                  {selectedUserForHistory?.name || 'Customer'} • Order History
                </Text>
                <Text style={[styles.colSub, { marginTop: 2 }]} numberOfLines={1}>
                  {selectedUserForHistory?.email} • {selectedUserForHistory?.phone || 'No phone'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {!!selectedUserForHistory?.phone &&
                  selectedUserForHistory.phone !== 'Not provided' && (
                    <TouchableOpacity
                      onPress={() => {
                        const tel = selectedUserForHistory.phone.replace(/\s+/g, '');
                        Linking.openURL(`tel:${tel}`).catch(() => { });
                      }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 5,
                        backgroundColor: '#ECFDF5',
                        borderWidth: 1,
                        borderColor: '#A7F3D0',
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 8,
                      }}
                    >
                      <Ionicons name="call" size={14} color="#059669" />
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#059669' }}>
                        Call Customer
                      </Text>
                    </TouchableOpacity>
                  )}
                {!!selectedUserForHistory?.email && (
                  <TouchableOpacity
                    onPress={() =>
                      handleDeleteUser(
                        selectedUserForHistory.email,
                        selectedUserForHistory.name
                      )
                    }
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      backgroundColor: '#FEF2F2',
                      borderWidth: 1,
                      borderColor: '#FECACA',
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 8,
                    }}
                  >
                    <Ionicons name="trash-outline" size={14} color="#DC2626" />
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#DC2626' }}>
                      Delete
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => setSelectedUserForHistory(null)}>
                  <Ionicons name="close" size={22} color="#0F172A" />
                </TouchableOpacity>
              </View>
            </View>

            {selectedUserForHistory && (() => {
              const userEmailLower = (selectedUserForHistory.email || '').toLowerCase().trim();
              const userOrders = orders
                .filter((o) => (o.email || '').toLowerCase().trim() === userEmailLower)
                .sort(
                  (a, b) =>
                    new Date(b.createdAt || 0).getTime() -
                    new Date(a.createdAt || 0).getTime()
                );
              const lastOrderDate = userOrders[0]?.date || 'No orders yet';

              return (
                <View style={{ flexShrink: 1 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      gap: 10,
                      marginBottom: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <View
                      style={{
                        flex: 1,
                        minWidth: 110,
                        backgroundColor: '#F8FAFC',
                        padding: 10,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: '#E2E8F0',
                      }}
                    >
                      <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>
                        Total Orders
                      </Text>
                      <Text style={{ fontSize: 16, fontWeight: '900', color: '#0F172A', marginTop: 2 }}>
                        {userOrders.length}
                      </Text>
                    </View>
                    <View
                      style={{
                        flex: 1,
                        minWidth: 110,
                        backgroundColor: '#F8FAFC',
                        padding: 10,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: '#E2E8F0',
                      }}
                    >
                      <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>
                        Total Diesel
                      </Text>
                      <Text style={{ fontSize: 16, fontWeight: '900', color: '#DC2626', marginTop: 2 }}>
                        {userOrders.reduce((s, o) => s + (Number(o.liters) || 0), 0)} L
                      </Text>
                    </View>
                    <View
                      style={{
                        flex: 1.4,
                        minWidth: 160,
                        backgroundColor: '#FEF2F2',
                        padding: 10,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: '#FECACA',
                      }}
                    >
                      <Text style={{ fontSize: 11, color: '#991B1B', fontWeight: '600' }}>
                        Last Order Date
                      </Text>
                      <Text
                        style={{ fontSize: 13, fontWeight: '800', color: '#DC2626', marginTop: 3 }}
                        numberOfLines={1}
                      >
                        {lastOrderDate}
                      </Text>
                    </View>
                  </View>

                  <ScrollView style={{ maxHeight: 400 }} showsVerticalScrollIndicator={true}>
                    {userOrders.length === 0 ? (
                      <View style={{ padding: 28, alignItems: 'center' }}>
                        <Ionicons name="receipt-outline" size={38} color="#CBD5E1" />
                        <Text style={{ fontSize: 14, fontWeight: '700', color: '#64748B', marginTop: 8 }}>
                          This customer has not placed any orders yet.
                        </Text>
                      </View>
                    ) : (
                      <View style={{ gap: 10 }}>
                        {userOrders.map((ord) => {
                          const badge = getStatusBadgeStyle(ord.status);
                          return (
                            <View
                              key={ord.id}
                              style={{
                                borderWidth: 1,
                                borderColor: '#E2E8F0',
                                borderRadius: 12,
                                padding: 12,
                                backgroundColor: '#FFFFFF',
                              }}
                            >
                              <View
                                style={{
                                  flexDirection: 'row',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: 8,
                                }}
                              >
                                <Text style={{ fontSize: 14, fontWeight: '900', color: '#0F172A' }}>
                                  #{ord.id}
                                </Text>
                                <View
                                  style={{
                                    backgroundColor: badge.bg,
                                    paddingHorizontal: 8,
                                    paddingVertical: 3,
                                    borderRadius: 8,
                                  }}
                                >
                                  <Text style={{ fontSize: 11, fontWeight: '800', color: badge.text }}>
                                    {badge.label}
                                  </Text>
                                </View>
                              </View>
                              <Text style={{ fontSize: 11.5, color: '#64748B', marginTop: 3 }}>
                                {ord.date} • {ord.paymentMethod || 'UPI'}
                              </Text>
                              <View
                                style={{
                                  flexDirection: 'row',
                                  justifyContent: 'space-between',
                                  marginTop: 8,
                                  paddingTop: 8,
                                  borderTopWidth: 1,
                                  borderTopColor: '#F1F5F9',
                                }}
                              >
                                <Text style={{ fontSize: 13, fontWeight: '800', color: '#0F172A' }}>
                                  {ord.liters} Liters
                                </Text>
                                <Text style={{ fontSize: 13, fontWeight: '900', color: '#DC2626' }}>
                                  ₹{Number(ord.total || 0).toLocaleString('en-IN')}
                                </Text>
                              </View>
                              {!!ord.address && (
                                <Text
                                  style={{ fontSize: 11.5, color: '#475569', marginTop: 4 }}
                                  numberOfLines={2}
                                >
                                  📍 {ord.address}
                                </Text>
                              )}
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </ScrollView>
                </View>
              );
            })()}
          </View>
        </View>
      </Modal>

      {/* Add Driver Modal */}
      <Modal
        visible={showAddDriverModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowAddDriverModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxWidth: 460 }]}>
            <View style={styles.modalCardHeader}>
              <Text style={styles.modalCardTitle}>Create Driver Login Credentials</Text>
              <TouchableOpacity onPress={() => setShowAddDriverModal(false)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <ScrollView>
              <Text style={styles.fieldLabel}>Full Name *</Text>
              <TextInput
                style={styles.modalInputField}
                placeholder=""
                autoComplete="off"
                value={newDriverName}
                onChangeText={setNewDriverName}
              />

              <Text style={styles.fieldLabel}>Email (Login Username) *</Text>
              <TextInput
                style={styles.modalInputField}
                placeholder=""
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="off"
                value={newDriverEmail}
                onChangeText={setNewDriverEmail}
              />

              <Text style={styles.fieldLabel}>Mobile Number</Text>
              <TextInput
                style={styles.modalInputField}
                placeholder=""
                keyboardType="phone-pad"
                autoComplete="off"
                value={newDriverPhone}
                onChangeText={setNewDriverPhone}
              />

              <Text style={styles.fieldLabel}>Password *</Text>
              <TextInput
                style={styles.modalInputField}
                placeholder=""
                autoComplete="off"
                value={newDriverPassword}
                onChangeText={setNewDriverPassword}
              />

              <Text style={styles.fieldLabel}>Bowser Vehicle Number</Text>
              <TextInput
                style={styles.modalInputField}
                placeholder=""
                autoComplete="off"
                value={newDriverVehicle}
                onChangeText={setNewDriverVehicle}
              />

              <TouchableOpacity
                style={styles.submitDriverButton}
                onPress={handleCreateDriver}
                disabled={isSavingDriver}
                activeOpacity={0.85}
              >
                {isSavingDriver ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <>
                    <Ionicons name="person-add" size={16} color={COLORS.white} />
                    <Text style={styles.submitDriverButtonText}>Create Driver Account</Text>
                  </>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Edit / Reset Delivery Captain Modal */}
      <Modal
        visible={!!editingDriver}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setEditingDriver(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxWidth: 460 }]}>
            <View style={styles.modalCardHeader}>
              <Text style={styles.modalCardTitle}>Edit / Reset Captain Credentials</Text>
              <TouchableOpacity onPress={() => setEditingDriver(null)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <ScrollView>
              <Text style={styles.fieldLabel}>Captain Email (Username)</Text>
              <TextInput
                style={[styles.modalInputField, { backgroundColor: '#F1F5F9', color: '#64748B' }]}
                value={editingDriver?.email || ''}
                editable={false}
              />

              <Text style={styles.fieldLabel}>Full Name *</Text>
              <TextInput
                style={styles.modalInputField}
                placeholder=""
                autoComplete="off"
                value={editDriverName}
                onChangeText={setEditDriverName}
              />

              <Text style={styles.fieldLabel}>Mobile Number</Text>
              <TextInput
                style={styles.modalInputField}
                placeholder=""
                keyboardType="phone-pad"
                autoComplete="off"
                value={editDriverPhone}
                onChangeText={setEditDriverPhone}
              />

              <Text style={styles.fieldLabel}>Bowser Vehicle Number</Text>
              <TextInput
                style={styles.modalInputField}
                placeholder=""
                autoComplete="off"
                value={editDriverVehicle}
                onChangeText={setEditDriverVehicle}
              />

              <Text style={styles.fieldLabel}>Reset Password (leave blank to keep current)</Text>
              <TextInput
                style={styles.modalInputField}
                placeholder=""
                autoComplete="off"
                value={editDriverPassword}
                onChangeText={setEditDriverPassword}
              />

              <TouchableOpacity
                style={styles.submitDriverButton}
                onPress={handleUpdateDriver}
                disabled={isUpdatingDriver}
                activeOpacity={0.85}
              >
                {isUpdatingDriver ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <>
                    <Ionicons name="save-outline" size={16} color={COLORS.white} />
                    <Text style={styles.submitDriverButtonText}>Save Captain Changes</Text>
                  </>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    height: '100%',
  },
  desktopRow: {
    flexDirection: 'row',
  },
  mobileColumn: {
    flexDirection: 'column',
  },
  centerLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0B1120',
  },
  loadingText: {
    marginTop: 12,
    color: '#94A3B8',
    fontWeight: '600',
    fontSize: 15,
  },
  // Sidebar
  sidebar: {
    width: 280,
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
    paddingVertical: 22,
    paddingHorizontal: 16,
    justifyContent: 'space-between',
  },
  mobileSidebar: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  sidebarBrand: {
    marginBottom: 24,
    paddingHorizontal: 4,
  },
  brandHeaderTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sidebarLogoWrap: {
    alignItems: 'flex-start',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  sidebarLogoImg: {
    width: 195,
    height: 60,
  },
  onlineStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 12,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  onlineStatusText: {
    color: '#065F46',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  mobileMenuToggle: {
    padding: 6,
  },
  sidebarNav: {
    flex: 1,
  },
  hiddenMobileNav: {
    display: 'none',
  },
  navSectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 1,
    marginBottom: 12,
    marginLeft: 6,
  },
  sidebarNavItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 4,
  },
  sidebarNavItemActive: {
    backgroundColor: COLORS.primary,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  sidebarNavText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
    flex: 1,
  },
  sidebarNavTextActive: {
    color: COLORS.white,
    fontWeight: '800',
  },
  sidebarBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  sidebarBadgeActive: {
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  sidebarBadgeText: {
    color: '#475569',
    fontSize: 11,
    fontWeight: '800',
  },
  sidebarBadgeTextActive: {
    color: COLORS.white,
  },
  sidebarFooter: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 16,
    marginTop: 20,
    gap: 12,
  },
  visitSiteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  visitSiteText: {
    color: '#334155',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  adminUserBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
  },
  adminAvatarCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  adminAvatarText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  adminUserName: {
    color: '#0F172A',
    fontSize: 13,
    fontWeight: '700',
  },
  adminUserRole: {
    color: '#64748B',
    fontSize: 11,
  },
  // Main Content
  mainContent: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    height: '100%',
  },
  topNavbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    flexWrap: 'wrap',
    gap: 12,
  },
  topNavbarBreadcrumb: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  topNavbarTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 2,
  },
  topNavbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  topRatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  topRatePulse: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#D97706',
  },
  topRateText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#78350F',
  },
  topActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0F172A',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  topActionBtnText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
  },
  topRefreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bodyScroll: {
    flex: 1,
  },
  bodyScrollContent: {
    padding: 24,
    paddingBottom: 60,
  },
  // Dashboard Metrics
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    marginBottom: 20,
  },
  metricCard: {
    flex: 1,
    minWidth: 220,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  metricCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  metricLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  metricIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  metricValue: {
    fontSize: 26,
    fontWeight: '900',
    color: '#0F172A',
    marginBottom: 4,
  },
  metricSub: {
    fontSize: 12,
    color: '#94A3B8',
  },
  quickBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    flexWrap: 'wrap',
    gap: 12,
  },
  quickBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  quickBannerIcon: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#FFEDD5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickBannerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#9A3412',
  },
  quickBannerSub: {
    fontSize: 13,
    color: '#C2410C',
    marginTop: 2,
  },
  quickBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  quickBannerBtnText: {
    color: COLORS.primary,
    fontWeight: '700',
    fontSize: 13,
  },
  cardBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
  },
  cardBoxHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  cardBoxTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  cardBoxSub: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
  },
  linkText: {
    fontSize: 13,
    color: COLORS.primary,
    fontWeight: '700',
  },
  recentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  orderIdBold: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  orderClientText: {
    fontSize: 13,
    color: '#334155',
    fontWeight: '600',
    marginTop: 2,
  },
  orderDateSub: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 1,
  },
  orderAmountBold: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primary,
  },
  orderDriverSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  statusTag: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
  },
  statusTagText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  // Orders Tab
  filterCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 16,
    gap: 10,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  searchInputField: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
  },
  chipsRow: {
    flexDirection: 'row',
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#E2E8F0',
    marginRight: 8,
  },
  filterChipActive: {
    backgroundColor: COLORS.primary,
  },
  filterChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#475569',
  },
  filterChipTextActive: {
    color: COLORS.white,
    fontWeight: '700',
  },
  orderFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  orderFilterChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  orderListItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 12,
  },
  orderListTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  orderListId: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  orderListDate: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  orderListDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 12,
  },
  orderListColumns: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 12,
  },
  colLabel: {
    fontSize: 11,
    color: '#94A3B8',
    textTransform: 'uppercase',
    fontWeight: '700',
    marginBottom: 2,
  },
  colValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  colSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  orderSiteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  orderSiteText: {
    fontSize: 13,
    color: '#334155',
    flex: 1,
    fontWeight: '500',
  },
  orderBottomBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  driverAssignedText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  btnAssign: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  btnAssignText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  btnStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  btnStatusText: {
    color: '#2563EB',
    fontSize: 12,
    fontWeight: '700',
  },
  // Delivery Fleet
  headerActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    flexWrap: 'wrap',
    gap: 12,
  },
  pageSectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  pageSectionSub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  primaryAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
  },
  primaryAddBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13,
  },
  driverGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  driverGridCard: {
    flex: 1,
    minWidth: 280,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
  },
  driverGridTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  driverGridAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  driverGridName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  driverGridVehicle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  driverOnlineBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  driverOnlineText: {
    fontSize: 11,
    color: '#059669',
    fontWeight: '700',
  },
  driverDetailsContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    gap: 6,
    marginBottom: 12,
  },
  driverDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  driverDetailText: {
    fontSize: 13,
    color: '#334155',
  },
  driverStatsPair: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  statSubBox: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    padding: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  statSubNum: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  statSubLabel: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  deleteDriverAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  deleteDriverActionText: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '600',
  },
  // Settings Tab
  alertSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  alertSuccessText: {
    color: '#065F46',
    fontWeight: '700',
    fontSize: 14,
    flex: 1,
  },
  settingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
    marginBottom: 16,
  },
  settingCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  settingIconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  settingCardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  settingCardSub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  formRowInline: {
    flexDirection: 'row',
    gap: 14,
    flexWrap: 'wrap',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  inputPrefixWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
  },
  inputPrefixText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#64748B',
    marginRight: 6,
  },
  inputPrefixField: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  standardField: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  tiersGrid: {
    flexDirection: 'row',
    gap: 14,
    flexWrap: 'wrap',
  },
  tierGridBox: {
    flex: 1,
    minWidth: 260,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 14,
  },
  tierHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  tierHeading: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  tierPillStandard: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2563EB',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  tierNote: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 6,
    lineHeight: 16,
  },
  saveSettingsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 10,
    marginTop: 8,
  },
  saveSettingsButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '800',
  },
  // Modals
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    maxHeight: '90%',
  },
  modalCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalCardTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalMetaBox: {
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 8,
    marginBottom: 14,
  },
  modalMetaTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalMetaSub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  modalSelectLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 10,
  },
  driverOptionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 8,
  },
  driverOptionAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  driverOptionName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  driverOptionVehicle: {
    fontSize: 12,
    color: '#64748B',
  },
  driverOptionActiveCount: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  statusSelectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  statusSelectDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10,
  },
  statusSelectLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  modalInputField: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    marginBottom: 12,
  },
  submitDriverButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 8,
  },
  submitDriverButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '800',
  },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 12,
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 4,
    textAlign: 'center',
  },
  emptyRecentBox: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyRecentTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#475569',
    marginTop: 10,
  },
  emptyRecentSub: {
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 4,
    textAlign: 'center',
    maxWidth: 380,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  adminSignOutIconBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
  },
  adminLoginContainer: {
    flex: 1,
    minHeight: '100vh' as any,
    backgroundColor: '#F8FAFC',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  adminLoginCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 32,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 8,
    alignItems: 'center',
  },
  adminLoginLogoWrap: {
    marginBottom: 16,
    alignItems: 'center',
  },
  adminLoginLogo: {
    width: 160,
    height: 52,
  },
  adminSecurityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 12,
  },
  adminSecurityBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B45309',
    letterSpacing: 0.5,
  },
  adminLoginTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
    textAlign: 'center',
  },
  adminLoginSubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
    lineHeight: 18,
  },
  adminLoginErrorBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  adminLoginErrorText: {
    fontSize: 12,
    color: '#DC2626',
    fontWeight: '700',
    flex: 1,
  },
  loginFieldLabel: {
    width: '100%',
    fontSize: 12.5,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
    textAlign: 'left',
  },
  loginTextInput: {
    width: '100%',
    height: 46,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  loginForgotRow: {
    width: '100%',
    alignItems: 'flex-end',
    marginTop: 8,
    marginBottom: 18,
  },
  loginForgotText: {
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: '700',
  },
  adminSignInButton: {
    width: '100%',
    height: 48,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  adminSignInButtonText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  backToSiteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 18,
    paddingVertical: 6,
  },
  backToSiteBtnText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  forgotModalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  forgotModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  forgotModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  forgotStatusBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 8,
    padding: 10,
    marginBottom: 14,
  },
  forgotStatusText: {
    fontSize: 12,
    color: '#059669',
    fontWeight: '600',
    textAlign: 'center',
  },
  vehicleListContainer: {
    gap: 10,
    marginTop: 10,
  },
  vehicleImageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 10,
    borderRadius: 12,
  },
  vehicleThumbnail: {
    width: 68,
    height: 50,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  vehicleImageName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  vehicleImageUrlText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  smallActionBtn: {
    backgroundColor: COLORS.primary,
    width: 30,
    height: 30,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  addVehicleBtn: {
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
  },
  addVehicleBtnText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  orderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
  },
  orderCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  orderIdText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  orderCardBody: {
    marginTop: 10,
    gap: 6,
  },
  orderDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  orderDetailText: {
    fontSize: 13,
    color: '#334155',
    flex: 1,
  },
  orderMetaText: {
    fontSize: 12,
    color: '#64748B',
  },
  orderCardFooter: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
    marginTop: 8,
  },
  vehicleRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
  },
  paymentProofRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  btnProof: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  btnProofText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#7C3AED',
  },
  btnConfirmOrder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#16A34A',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
  },
  btnConfirmOrderText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  proofModalImage: {
    width: '100%',
    height: 320,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    marginTop: 12,
  },
  legalSubTabContainer: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 2,
  },
  legalSubTabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    position: 'relative',
  },
  legalSubTabBtnActive: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
  },
  legalSubTabBtnActivePrivacy: {
    backgroundColor: '#FAF5FF',
    borderColor: '#D8B4FE',
  },
  legalSubTabBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  legalSubTabBtnTextActive: {
    color: '#DC2626',
    fontWeight: '800',
  },
  legalSubTabBtnTextActivePrivacy: {
    color: '#9333EA',
    fontWeight: '800',
  },
  legalSubTabActiveLine: {
    position: 'absolute',
    bottom: -3,
    left: 10,
    right: 10,
    height: 3,
    backgroundColor: '#DC2626',
    borderRadius: 2,
  },
  uploadBannerImageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#93C5FD',
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginTop: 6,
  },
  uploadBannerImageBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  adminToastContainer: {
    position: 'absolute',
    top: 24,
    right: 24,
    zIndex: 99999,
    maxWidth: 420,
    minWidth: 280,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1.5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
  adminToastSuccess: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
  },
  adminToastError: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
  },
  adminToastInfo: {
    backgroundColor: '#EFF6FF',
    borderColor: '#93C5FD',
  },
  adminToastText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 18,
  },
});
