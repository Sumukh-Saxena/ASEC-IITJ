import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TaskItem, VerticalSummary } from '../api/contract';
import { Pressable, Text, TextInput } from '../theme/controls';
import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema, minTouchTarget } from '../theme/tokens';
import { Segments } from './WorkspaceLayout';

const FILTERS = ['Active', 'Past', 'All'] as const;
type Filter = (typeof FILTERS)[number];

export function isPastTask(task: TaskItem): boolean {
  return task.cancellation === 'CANCELLED' || task.approval_state === 'DENIED' ||
    task.my_assignment?.agreement === 'DENIED' || task.my_assignment?.work_status === 'COMPLETED';
}

export function filterTaskRows(tasks: TaskItem[], search: string, filter: Filter): TaskItem[] {
  const query = search.trim().toLocaleLowerCase();
  return tasks.filter((task) => (filter === 'All' || isPastTask(task) === (filter === 'Past')) &&
    task.description.toLocaleLowerCase().includes(query))
    .sort((left, right) => Number(isPastTask(left)) - Number(isPastTask(right)));
}

export function useTaskRowFilters() {
  const [filter, setFilter] = useState<Filter>('All');
  const [search, setSearch] = useState('');
  return { filter, setFilter, search, setSearch };
}

export function TaskRowFilters({ filter, search, setFilter, setSearch }: ReturnType<typeof useTaskRowFilters>) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.filters}>
      <TextInput style={styles.search} value={search} onChangeText={setSearch}
        placeholder="Search loaded tasks" accessibilityLabel="Search loaded tasks" />
      <Segments items={FILTERS} selected={filter} onSelect={setFilter} label="Task status filter" />
    </View>
  );
}

export function TaskRow({ task, status, verticals = [], onPress, testID }: {
  task: TaskItem;
  status: string;
  verticals?: VerticalSummary[];
  onPress: () => void;
  testID?: string;
}) {
  const styles = useThemedStyles(createStyles);
  const vertical = verticals.find((entry) => entry.id === task.responsible_vertical_id);
  const assigner = task.my_assignment?.assigned_by;
  return (
    <Pressable accessibilityRole="button" testID={testID} onPress={onPress} style={styles.row}>
      <Text style={styles.title}>{task.description}</Text>
      <Text style={styles.status}>{status}</Text>
      {task.responsible_vertical_id !== null && task.responsible_vertical_id !== undefined && (
        <Text style={styles.meta}>{vertical?.name ?? `Vertical ${task.responsible_vertical_id}`}</Text>
      )}
      {assigner && <Text style={styles.meta}>Assigned by {assigner.name} · {assigner.role}</Text>}
    </Pressable>
  );
}

const createStyles = ({ colors, spacing, fontSizes, fontWeights, borders, radii }: ThemeSchema) => StyleSheet.create({
  row: { minHeight: minTouchTarget, paddingVertical: spacing.md, borderBottomWidth: borders.standard, borderColor: colors.borderLight, gap: spacing.xs },
  title: { fontSize: fontSizes.lg, fontWeight: fontWeights.semibold },
  status: { color: colors.information, fontWeight: fontWeights.semibold },
  meta: { color: colors.textMuted, fontSize: fontSizes.sm },
  filters: { gap: spacing.md, marginBottom: spacing.md },
  search: { borderColor: colors.border, borderWidth: borders.standard, borderRadius: radii.md, paddingHorizontal: spacing.xl },
});
