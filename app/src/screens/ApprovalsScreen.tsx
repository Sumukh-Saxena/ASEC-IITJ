import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Pressable, Text } from '../theme/controls';
import { ApprovalRequest } from '../api/contract';
import { ApiError } from '../api/errors';
import { StatusChip } from '../components/StatusChip';
import { DashboardApi } from '../dashboard/dashboardApi';
import { approvalStatusKind } from '../theme/status';
import { ageSecondsFromIso, formatElapsed } from '../utils/time';
import { ScreenState } from './ScreenState';

export interface ApprovalsScreenProps {
  api: DashboardApi;
  getToken: () => Promise<string | null>;
  onSelectApproval: (requestId: number) => void;
  pendingOnly?: boolean;
  refreshKey?: number;
}

export function ApprovalsScreen({
  api,
  getToken,
  onSelectApproval,
  pendingOnly = false,
  refreshKey,
}: ApprovalsScreenProps) {
  const styles = useThemedStyles(createStyles);
  const [items, setItems] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      const response = await api.approvals(token);
      const ordered = [...response.approvals].sort((left, right) => {
        const leftStale = left.decision === null && left.stale === true;
        const rightStale = right.decision === null && right.stale === true;
        if (leftStale !== rightStale) {
          return leftStale ? -1 : 1;
        }
        if (left.decision === null && right.decision !== null) return -1;
        if (left.decision !== null && right.decision === null) return 1;
        const byCreated = left.created_at.localeCompare(right.created_at);
        if (byCreated !== 0) return byCreated;
        return left.request_id - right.request_id;
      });
      setItems(ordered);
    } catch (cause) {
      setError(cause);
    } finally {
      setLoading(false);
    }
  }, [api, getToken]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load, refreshKey]);

  if (loading && items.length === 0) {
    return <ScreenState status="loading" />;
  }
  if (error && items.length === 0) {
    return (
      <ScreenState
        status="error"
        error={error}
        onRetry={() => load().catch(() => undefined)}
      />
    );
  }
  const visibleItems = pendingOnly ? items.filter((item) => item.decision === null) : items;
  if (visibleItems.length === 0) {
    return <ScreenState status="empty" emptyMessage="No pending approvals." />;
  }

  return (
    <FlatList contentContainerStyle={styles.container} data={visibleItems}
      keyExtractor={(item) => String(item.request_id)} refreshing={loading} onRefresh={load}
      ListHeaderComponent={error ? <Text accessibilityRole="alert" style={styles.errorText}>Could not refresh approvals. Showing saved results.</Text> : undefined}
      renderItem={({ item }) => {
        const ageSeconds =
          item.elapsed_seconds ?? ageSecondsFromIso(item.created_at);
        return (
          <Pressable
            key={item.request_id}
            testID={`approval-row-${item.request_id}`}
            accessibilityRole="button"
            onPress={() => onSelectApproval(item.request_id)}
            style={styles.row}
          >
            <View style={styles.header}>
              <Text style={styles.title}>{item.task_description}</Text>
              <StatusChip
                kind={approvalStatusKind(item.decision, item.stale)}
                testID={`approval-status-${item.request_id}`}
              />
            </View>
            <Text style={styles.detail}>
              Requested by {item.requester_name}
            </Text>
            <Text style={styles.detail}>
              {item.source_vertical_name} → {item.responsible_vertical_name}
            </Text>
            <Text
              testID={`approval-age-${item.request_id}`}
              style={styles.detail}
            >
              Age {formatElapsed(ageSeconds)}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: { padding: spacing["4xl"], gap: spacing.lg, backgroundColor: colors.surface, flexGrow: 1 },
  row: { borderWidth: borders.standard, borderColor: colors.border, borderRadius: radii.md, padding: spacing["2xl"] },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md },
  title: { flex: 1, color: colors.textPrimary, fontSize: fontSizes.lg, fontWeight: fontWeights.semibold },
  detail: { color: colors.textMuted, fontSize: fontSizes.sm, marginTop: spacing.sm },
  errorText: { color: colors.destructive, marginTop: spacing.md },
});
