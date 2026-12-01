/**
 * Shared helpers for Subscription Delivery scheduling & today's completion state.
 */

export const getIstDateKey = (input?: string | Date): string => {
  const dt = input ? new Date(input) : new Date();
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
};

export const isSubscriptionRefillOrder = (order: any): boolean =>
  Boolean(
    order &&
      ((order.paymentMethod || '').includes('Subscription Refill') ||
        (order.statusText || '').includes('Subscription Refill'))
  );

export const hasDeliveredSubscriptionOrderToday = (orders: any[]): boolean => {
  if (!Array.isArray(orders)) return false;
  const todayKey = getIstDateKey(new Date());
  return orders.some((o) => {
    if (!isSubscriptionRefillOrder(o) || o.status !== 'delivered') return false;
    return getIstDateKey(o.deliveredAt || o.createdAt) === todayKey;
  });
};

export const getNextDeliveryLabel = (
  days: string[],
  frequency: 'weekly' | 'monthly' = 'weekly',
  skipToday = false
): string => {
  if (frequency === 'monthly') {
    const now = new Date();
    if (now.getDate() === 1 && !skipToday) return 'Today';
    return '1st of next month';
  }
  if (!days || days.length === 0) return 'Scheduled';
  const dayMap: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0 };
  const today = new Date().getDay();
  const getDiff = (day: string) => {
    const raw = ((dayMap[day] ?? today) - today + 7) % 7;
    return skipToday && raw === 0 ? 7 : raw;
  };
  const sortedDays = [...days].sort((a, b) => getDiff(a) - getDiff(b));
  const nextDay = sortedDays[0];
  const diff = getDiff(nextDay);
  if (diff === 0) return `Today (${nextDay})`;
  if (diff === 1) return `Tomorrow (${nextDay})`;
  return `${nextDay} (in ${diff} days)`;
};
