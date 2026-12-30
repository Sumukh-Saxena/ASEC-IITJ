import { useThemedStyles, fontFamily } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Pressable, Text } from '../theme/controls';
import { TaskProgress } from '../api/contract';
import { ApiError } from '../api/errors';
import { DashboardApi } from '../dashboard/dashboardApi';
import { ScreenState } from './ScreenState';
import { TaskProgressBar } from '../components/TaskProgressBar';

export interface HeadOverviewScreenProps {
  api: DashboardApi;
  getToken: () => Promise<string | null>;
  onSelectTask: (taskId: number) => void;
}

export function HeadOverviewScreen({
  api,
  getToken,
  onSelectTask,
}: HeadOverviewScreenProps) {
  const styles = useThemedStyles(createStyles);
  const [items, setItems] = useState<TaskProgress[]>([]);
  const [crossVerticalTasks, setCrossVerticalTasks] = useState<TaskProgress['task'][]>([]);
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
      const response = await api.head(token);
      setItems(response.tasks);
      setCrossVerticalTasks(response.cross_vertical_tasks);
    } catch (cause) {
      setError(cause);
    } finally {
      setLoading(false);
    }
  }, [api, getToken]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  if (loading && items.length === 0 && crossVerticalTasks.length === 0) {
    return <ScreenState status="loading" />;
  }
  if (error && items.length === 0 && crossVerticalTasks.length === 0) {
    return (
      <ScreenState
        status="error"
        error={error}
        onRetry={() => load().catch(() => undefined)}
      />
    );
  }
  if (items.length === 0 && crossVerticalTasks.length === 0) {
    return <ScreenState status="empty" emptyMessage="No tasks for this vertical." />;
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>Vertical overview</Text>
      {items.map((item) => (
        <Pressable
          key={item.task.id}
          testID={`head-task-${item.task.id}`}
          accessibilityRole="button"
          onPress={() => onSelectTask(item.task.id)}
          style={styles.row}
        >
          <Text style={styles.title}>{item.task.description}</Text>
          <Text style={styles.detail}>
            {item.assignees.filter((entry) => entry.work_status === 'IN_PROGRESS').length} in progress ·{' '}
            {item.task.completed_count} completed
          </Text>
          <TaskProgressBar total={item.assignees.length} complete={item.task.completed_count} />
        </Pressable>
      ))}
      <Text style={styles.heading}>Cross-vertical tasks</Text>
      {crossVerticalTasks.map((item) => (
        <Pressable
          key={item.id}
          testID={`head-cross-task-${item.id}`}
          accessibilityRole="button"
          onPress={() => onSelectTask(item.id)}
          style={styles.row}
        >
          <Text style={styles.title}>{item.description}</Text>
          <Text style={styles.detail}>
            Vertical {item.source_vertical_id} → Vertical {item.responsible_vertical_id}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, typography, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: { padding: spacing["4xl"], gap: spacing.lg, backgroundColor: colors.surface, flexGrow: 1 },
  heading: { fontFamily: fontFamily(typography.display), color: colors.textPrimary, fontSize: fontSizes["2xl"], fontWeight: fontWeights.bold, marginTop: spacing.md },
  row: { borderWidth: borders.standard, borderColor: colors.border, borderRadius: radii.md, padding: spacing["2xl"] },
  title: { color: colors.textPrimary, fontSize: fontSizes.lg, fontWeight: fontWeights.semibold },
  detail: { color: colors.textMuted, fontSize: fontSizes.sm, marginTop: spacing.sm },
});
