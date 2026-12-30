import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Pressable, Text } from '../theme/controls';
import { newIdempotencyKey } from '../api/client';
import { NotificationItem } from '../api/contract';
import { ApiError } from '../api/errors';
import { NotificationsApi } from '../notifications/notificationsApi';
import { parsePushDeepLink, PushRouteIntent } from '../push/deepLink';
import { messageForApiError, NO_NOTIFICATIONS_MESSAGE } from './messages';
import { ScreenState } from './ScreenState';

export interface NotificationInboxScreenProps {
  api: NotificationsApi;
  getToken: () => Promise<string | null>;
  onUnreadCountChange?: (count: number) => void;
  refreshKey?: number;
  bannerMessage?: string | null;
  onOpenIntent?: (intent: PushRouteIntent) => void;
}

export function NotificationInboxScreen({
  api,
  getToken,
  onUnreadCountChange,
  bannerMessage,
  refreshKey,
  onOpenIntent,
}: NotificationInboxScreenProps) {
  const styles = useThemedStyles(createStyles);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const loadVersion = useRef(0);
  const inFlightRef = useRef<Set<number>>(new Set());
  const keysRef = useRef<Map<number, string>>(new Map());

  useEffect(() => {
    if (loaded) onUnreadCountChange?.(items.filter((item) => item.read_at === null).length);
  }, [items, loaded, onUnreadCountChange]);

  const load = useCallback(
    async (isRefresh = false) => {
      const version = ++loadVersion.current;
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);
      try {
        const token = await getToken();
        if (!token) {
          throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
        }
        const res = await api.list(token, filter === 'unread');
        if (version !== loadVersion.current) return;
        setItems(res.notifications);
        setLoaded(true);
      } catch (error) {
        if (version === loadVersion.current) setLoadError(error);
      } finally {
        if (version === loadVersion.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [api, filter, getToken],
  );

  useEffect(() => {
    load(false).catch(() => undefined);
  }, [load, refreshKey]);

  const handlePress = async (item: NotificationItem) => {
    if (inFlightRef.current.has(item.notification_id)) {
      return;
    }
    inFlightRef.current.add(item.notification_id);
    setActionError(null);

    try {
      if (item.read_at === null) {
        let key = keysRef.current.get(item.notification_id);
        if (!key) {
          key = newIdempotencyKey();
          keysRef.current.set(item.notification_id, key);
        }
        const token = await getToken();
        if (!token) throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
        await api.markRead(token, item.notification_id, key);
        keysRef.current.delete(item.notification_id);
        loadVersion.current += 1;
        setItems((previous) => previous.map((entry) => entry.notification_id === item.notification_id
          ? { ...entry, read_at: entry.read_at ?? 'read' } : entry));
        setLoading(false);
        setRefreshing(false);
      }
      // The inbox never opens proposal review; all other recognized destinations
      // use the same parser and dispatcher as push taps.
      const intent = item.event_type === 'PROPOSAL_READY'
        ? { kind: 'inbox' as const }
        : parsePushDeepLink(item.deep_link);
      if (intent.kind !== 'inbox') onOpenIntent?.(intent);
    } catch (error) {
      setActionError(messageForApiError(error));
    } finally {
      inFlightRef.current.delete(item.notification_id);
    }
  };

  return (
    <View style={styles.container}>
      {bannerMessage ? <Text style={styles.banner}>{bannerMessage}</Text> : null}
      {actionError ? <Text style={styles.actionError}>{actionError}</Text> : null}
      {loadError && items.length > 0 ? (
        <Text style={styles.actionError}>{messageForApiError(loadError)}</Text>
      ) : null}
      <View accessibilityRole="tablist" style={styles.filters}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: filter === 'all' }}
          onPress={() => setFilter('all')}
          style={[styles.filter, filter === 'all' ? styles.filterSelected : null]}
          testID="notification-filter-all"
        >
          <Text style={[styles.filterText, filter === 'all' ? styles.filterTextSelected : null]}>
            All
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: filter === 'unread' }}
          onPress={() => setFilter('unread')}
          style={[styles.filter, filter === 'unread' ? styles.filterSelected : null]}
          testID="notification-filter-unread"
        >
          <Text style={[styles.filterText, filter === 'unread' ? styles.filterTextSelected : null]}>
            Unread
          </Text>
        </Pressable>
      </View>
      <FlatList
        testID="notifications-list"
        data={items}
        keyExtractor={(item) => String(item.notification_id)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              load(true).catch(() => undefined);
            }}
          />
        }
        ListEmptyComponent={
          loading ? (
            <ScreenState status="loading" />
          ) : loadError ? (
            <ScreenState
              status="error"
              error={loadError}
              onRetry={() => load(false).catch(() => undefined)}
            />
          ) : (
            <ScreenState status="empty" emptyMessage={NO_NOTIFICATIONS_MESSAGE} />
          )
        }
        renderItem={({ item }) => {
          const unread = item.read_at === null;
          return (
            <Pressable
              testID={`notification-item-${item.notification_id}`}
              accessibilityRole="button"
              onPress={() => {
                handlePress(item).catch(() => undefined);
              }}
              style={[styles.row, unread ? styles.rowUnread : null]}
            >
              <View style={styles.rowHeader}>
                <Text style={styles.title}>{item.title}</Text>
                {unread ? <Text style={styles.badge}>Unread</Text> : null}
              </View>
              <Text style={styles.body}>{item.body}</Text>
              <Text style={styles.meta}>{item.created_at}</Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  banner: {
    backgroundColor: colors.warningLight,
    color: colors.warning,
    padding: spacing.xl,
    fontSize: fontSizes.sm,
  },
  filters: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing["3xl"],
    paddingVertical: spacing.lg,
    borderBottomWidth: borders.standard,
    borderBottomColor: colors.borderLight,
  },
  filter: {
    borderRadius: radii.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing["2xl"],
    backgroundColor: colors.surfaceSubtle,
  },
  filterSelected: { backgroundColor: colors.primary },
  filterText: { color: colors.textSecondary, fontWeight: fontWeights.semibold },
  filterTextSelected: { color: colors.surface },
  actionError: {
    backgroundColor: colors.destructiveLightStrong,
    color: colors.destructive,
    padding: spacing.xl,
    fontSize: fontSizes.sm,
  },
  row: {
    padding: spacing["3xl"],
    borderBottomWidth: borders.standard,
    borderBottomColor: colors.borderLight,
  },
  rowUnread: {
    backgroundColor: colors.primaryLight,
  },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  title: {
    fontSize: fontSizes.lg,
    fontWeight: fontWeights.semibold,
    color: colors.textPrimary,
    flex: 1,
  },
  badge: {
    fontSize: fontSizes.xs,
    fontWeight: fontWeights.bold,
    color: colors.primary,
    marginLeft: spacing.md,
  },
  body: {
    fontSize: fontSizes.md,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  meta: {
    fontSize: fontSizes.xs,
    color: colors.textSubtle,
  },
});
