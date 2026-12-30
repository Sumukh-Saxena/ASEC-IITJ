import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { FlatList, StyleSheet, View } from 'react-native';
import { Text } from '../theme/controls';
import { TaskItem, TaskScope, TasksResponse, VerticalSummary } from '../api/contract';
import { ApiError } from '../api/errors';
import { filterTaskRows, TaskRow, TaskRowFilters, useTaskRowFilters } from '../components/TaskRow';
import { Button } from '../components/Button';
import { TasksApi } from '../tasks/tasksApi';

import { ScreenState } from './ScreenState';

export function WorkListScreen({ api, getToken, scope, onSelect, verticals }: {
  api: TasksApi;
  getToken: () => Promise<string | null>;
  scope: TaskScope;
  verticals?: VerticalSummary[];
  onSelect: (id: number) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const filters = useTaskRowFilters();
  const [page, setPage] = useState<TasksResponse | null>(null);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      setPage(await api.list(token, { scope, offset }));
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, [api, getToken, scope, offset]);

  useFocusEffect(useCallback(() => { load().catch(() => undefined); }, [load]));

  function status(task: TaskItem): string {
    if (task.cancellation === 'CANCELLED') return 'Cancelled';
    if (task.approval_state === 'PENDING') return 'Awaiting approval';
    if (task.approval_state === 'DENIED') return 'Approval denied';
    if (scope === 'assigned') {
      return task.my_assignment
        ? `${task.my_assignment.agreement} · ${task.my_assignment.work_status}`
        : 'Delegated assignment';
    }
    return `${task.completed_count} completed · ${task.accepted_count} accepted`;
  }

  if (error && !page) return <ScreenState status="error" error={error} onRetry={load} />;
  if (!page) return <ScreenState status="loading" />;

  return (
    <View style={styles.fill}>
      {error ? <Text accessibilityRole="alert">Could not refresh this page. Showing saved results.</Text> : null}
      <FlatList
      contentContainerStyle={styles.list}
      data={filterTaskRows(page.tasks, filters.search, filters.filter)}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<TaskRowFilters {...filters} />}
      keyExtractor={(task) => String(task.id)}
      refreshing={loading}
      onRefresh={load}
      renderItem={({ item }) => (
        <TaskRow task={item} status={status(item)} verticals={verticals} onPress={() => onSelect(item.id)} />
      )}
      ListEmptyComponent={<Text style={styles.status}>No tasks on this page.</Text>}
      ListFooterComponent={(
        <View style={styles.footer}>
          {offset > 0 ? <Button label="Previous page" variant="secondary" disabled={loading} onPress={() => setOffset(Math.max(0, offset - page.limit))} /> : null}
          {page.tasks.length === page.limit ? <Button label="Next page" variant="secondary" disabled={loading} onPress={() => setOffset(offset + page.limit)} /> : null}
        </View>
      )}
      />
    </View>
  );
}

const createStyles = ({ colors, spacing, fontSizes, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  fill: { flex: 1 },
  list: { padding: spacing['3xl'], flexGrow: 1, backgroundColor: colors.surface },
  row: { borderBottomWidth: borders.standard, borderColor: colors.borderLight, paddingVertical: spacing['3xl'] },
  title: { color: colors.textPrimary, fontWeight: fontWeights.bold, fontSize: fontSizes.lg },
  status: { color: colors.textMuted, marginTop: spacing.xs },
  footer: { flexDirection: 'row', gap: spacing.md, paddingTop: spacing.xl },
});
