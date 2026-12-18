import React, { useRef, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';

export type LocationDisclosureMode = 'foreground' | 'background';

export function useLocationDisclosure() {
  const [visible, setVisible] = useState(false);
  const resolverRef = useRef<((accepted: boolean) => void) | null>(null);

  const confirmDisclosureBeforeRequest = async (): Promise<boolean> => {
    if (Platform.OS === 'web') return true;
    try {
      const existing = await Location.getForegroundPermissionsAsync();
      if (existing.status === 'granted') return true;
    } catch {}
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setVisible(true);
    });
  };

  const handleAcceptDisclosure = () => {
    setVisible(false);
    const r = resolverRef.current;
    resolverRef.current = null;
    r?.(true);
  };

  const handleDeclineDisclosure = () => {
    setVisible(false);
    const r = resolverRef.current;
    resolverRef.current = null;
    r?.(false);
  };

  return {
    disclosureVisible: visible,
    confirmDisclosureBeforeRequest,
    handleAcceptDisclosure,
    handleDeclineDisclosure,
  };
}

interface LocationDisclosureModalProps {
  visible: boolean;
  mode?: LocationDisclosureMode;
  inlineOverlay?: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

export const LocationDisclosureModal: React.FC<LocationDisclosureModalProps> = ({
  visible,
  mode = 'foreground',
  inlineOverlay = false,
  onAccept,
  onDecline,
}) => {
  if (!visible) return null;

  const isBackground = mode === 'background';

  const cardContent = (
    <View style={styles.backdrop}>
      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <Ionicons name="navigate" size={30} color={COLORS.primary} />
        </View>

        <Text style={styles.title}>Location Data Disclosure</Text>

        <ScrollView style={styles.scrollArea} showsVerticalScrollIndicator={false}>
          <Text style={styles.bodyText}>
            {isBackground
              ? 'Extra Diesel collects and transmits your precise GPS location data to enable live fuel bowser tracking, route navigation, and automated arrival alerts for customers and dispatch administrators, even when the app is closed or not in use.'
              : 'Extra Diesel accesses your precise device location while you are using the app when you tap Locate Me, to detect your street address and pin your fueling site for diesel delivery.'}
          </Text>

          <View style={styles.detailsBox}>
            <View style={styles.detailRow}>
              <Ionicons name="location-outline" size={18} color="#059669" />
              <Text style={styles.detailText}>
                <Text style={styles.detailLabel}>Data Accessed: </Text>
                {isBackground
                  ? 'Precise GPS coordinates, speed, and heading.'
                  : 'Precise device GPS coordinates (while using the app).'}
              </Text>
            </View>

            <View style={styles.detailRow}>
              <Ionicons name="share-social-outline" size={18} color="#2563EB" />
              <Text style={styles.detailText}>
                <Text style={styles.detailLabel}>Usage & Sharing: </Text>
                {isBackground
                  ? 'Shared in real time with the customer receiving the order and Extra Diesel dispatch admins for live delivery tracking.'
                  : 'Used to resolve your delivery address and shared with our dispatch team and bowser captain solely to fulfill your fuel order.'}
              </Text>
            </View>

            <View style={styles.detailRow}>
              <Ionicons name="time-outline" size={18} color="#D97706" />
              <Text style={styles.detailText}>
                <Text style={styles.detailLabel}>
                  {isBackground ? 'Background Access: ' : 'When Accessed: '}
                </Text>
                {isBackground
                  ? 'Continues while navigating in Google Maps or when the app is closed or not in use during active deliveries.'
                  : 'Only accessed on-demand when you tap Locate Me. Customer location is never collected in the background.'}
              </Text>
            </View>
          </View>
        </ScrollView>

        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.acceptBtn}
            onPress={onAccept}
            activeOpacity={0.85}
          >
            <Ionicons name="checkmark-circle" size={18} color={COLORS.white} />
            <Text style={styles.acceptBtnText}>Accept & Continue</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.declineBtn}
            onPress={onDecline}
            activeOpacity={0.75}
          >
            <Text style={styles.declineBtnText}>Decline</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  if (inlineOverlay) {
    return <View style={styles.inlineOverlayRoot}>{cardContent}</View>;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDecline}
    >
      {cardContent}
    </Modal>
  );
};

const styles = StyleSheet.create({
  inlineOverlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
    elevation: 9999,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '90%',
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 22,
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.2,
        shadowRadius: 14,
      },
      android: {
        elevation: 12,
      },
      web: {
        boxShadow: '0 10px 30px rgba(0,0,0,0.2)',
      } as any,
    }),
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: '900',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 10,
  },
  scrollArea: {
    width: '100%',
    marginBottom: 16,
  },
  bodyText: {
    fontSize: 13.5,
    color: '#334155',
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 14,
    fontWeight: '500',
  },
  detailsBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 13,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  detailText: {
    flex: 1,
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 18,
  },
  detailLabel: {
    fontWeight: '800',
    color: '#0F172A',
  },
  actions: {
    width: '100%',
    gap: 10,
  },
  acceptBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#059669',
    paddingVertical: 14,
    borderRadius: 12,
    width: '100%',
  },
  acceptBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  declineBtn: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    width: '100%',
  },
  declineBtnText: {
    color: '#475569',
    fontSize: 14,
    fontWeight: '700',
  },
});
