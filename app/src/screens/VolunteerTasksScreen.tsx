import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Text } from '../theme/controls';
import { TaskItem, VerticalSummary } from '../api/contract';
import { filterTaskRows, TaskRow, TaskRowFilters, useTaskRowFilters } from '../components/TaskRow';
import { ApiError } from '../api/errors';
import { DashboardApi } from '../dashboard/dashboardApi';
import {
  FIRST_50_LIMIT_MESSAGE,
  NO_MY_TASKS_MESSAGE,
  NO_OPEN_TASKS_MESSAGE,
} from './messages';
import { ScreenState } from './ScreenState';

export interface VolunteerTasksScreenProps {
  mode: 'myTasks' | 'openTasks';
  api: DashboardApi;
  getToken: () => Promise<string | null>;
  verticals?: VerticalSummary[];
  refreshKey?: number;
  onSelectTask: (taskId: number) => void;
}

export function VolunteerTasksScreen({
  mode,
  api,
  getToken,
  onSelectTask,
  verticals,
  refreshKey,
}: VolunteerTasksScreenProps) {
  const styles = useThemedStyles(createStyles);
  const filters = useTaskRowFilters();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const token = await getToken();
        if (!token) {
          throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
        }
        const res = await api.volunteer(token);
        setTasks(mode === 'myTasks' ? res.tasks : res.open_tasks);
        setHasMore(
          mode === 'myTasks' ? res.has_more.tasks : res.has_more.open_tasks,
        );
      } catch (err) {
        setError(err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [api, getToken, mode],
  );

  useEffect(() => {
    load(false).catch(() => undefined);
  }, [load, refreshKey]);

  if (loading && tasks.length === 0) {
    return <ScreenState status="loading" />;
  }

  if (error && tasks.length === 0) {
    return (
      <ScreenState
        status="error"
        error={error}
        onRetry={() => {
          load(false).catch(() => undefined);
        }}
      />
    );
  }

  return (
    <View style={styles.container}>
      {error ? <Text accessibilityRole="alert">Could not refresh. Showing saved tasks.</Text> : null}
      {hasMore ? (
        <Text testID="list-limit-note" style={styles.limitNote}>
          {FIRST_50_LIMIT_MESSAGE}
        </Text>
      ) : null}
      <FlatList
        testID="volunteer-tasks-list"
        data={filterTaskRows(tasks, filters.search, filters.filter)}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={<TaskRowFilters {...filters} />}
        ListEmptyComponent={<ScreenState status="empty" emptyMessage={tasks.length
          ? 'No matching loaded tasks.' : mode === 'myTasks' ? NO_MY_TASKS_MESSAGE : NO_OPEN_TASKS_MESSAGE} />}
        keyExtractor={(item) => String(item.id)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              load(true).catch(() => undefined);
            }}
          />
        }
        renderItem={({ item }) => (
          <TaskRow task={item} testID={`task-row-${item.id}`} verticals={verticals}
            status={item.cancellation === 'CANCELLED' ? 'Cancelled' : item.my_assignment
              ? `${item.my_assignment.agreement} · ${item.my_assignment.work_status}`
              : `${item.assignment_mode} · Accepted ${item.accepted_count}`}
            onPress={() => onSelectTask(item.id)} />
        )}
      />
    </View>
  );
}

const createStyles = ({ colors, spacing, fontSizes, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  limitNote: {
    color: colors.warning,
    backgroundColor: colors.warningLight,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    fontSize: fontSizes.sm,
  },
  row: {
    padding: spacing["3xl"],
    borderBottomWidth: borders.standard,
    borderBottomColor: colors.borderLight,
  },
  title: {
    fontSize: fontSizes.lg,
    fontWeight: fontWeights.semibold,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  meta: {
    fontSize: fontSizes.sm,
    color: colors.textMuted,
  },
});
