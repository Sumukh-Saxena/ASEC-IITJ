import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Pressable, Text, TextInput } from '../theme/controls';
import { VerticalMember, VerticalSummary } from '../api/contract';
import { newIdempotencyKey } from '../api/client';
import { Button } from '../components/Button';
import { TasksApi } from '../tasks/tasksApi';
import {
  EMPTY_TASK_DESCRIPTION_MESSAGE,
  INVALID_PEOPLE_MESSAGE,
  messageForApiError,
} from './messages';

export interface CreateFcoTaskScreenProps {
  tasksApi: TasksApi;
  getToken: () => Promise<string | null>;
  verticals: VerticalSummary[];
  onCreated: (taskId: number) => void;
}

/**
 * FCO vertical task creation screen (FR-TSK-17, FR-UI-09).
 * Supports INTERNAL tasks (EXPLICIT via searchable AH/volunteer picker or OPEN).
 */
export function CreateFcoTaskScreen({
  tasksApi,
  getToken,
  verticals,
  onCreated,
}: CreateFcoTaskScreenProps) {
  const styles = useThemedStyles(createStyles);
  const [selectedVerticalId, setSelectedVerticalId] = useState<number>(
    verticals[0]?.id ?? 0,
  );
  const [mode, setMode] = useState<'OPEN' | 'EXPLICIT'>('OPEN');
  const [description, setDescription] = useState('');
  const [peopleNeeded, setPeopleNeeded] = useState('');
  const [members, setMembers] = useState<VerticalMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedIds([]);
    setSearchQuery('');
    if (mode !== 'EXPLICIT' || !selectedVerticalId || !tasksApi.verticalMembers) {
      setMembers([]);
      setMembersError(null);
      setMembersLoading(false);
      return undefined;
    }
    let live = true;
    setMembersLoading(true);
    setMembersError(null);
    getToken()
      .then(async (token) => {
        if (!token) {
          throw new Error('Please sign in again.');
        }
        const response = await tasksApi.verticalMembers!(token, selectedVerticalId);
        if (live) {
          setMembers(response.members);
        }
      })
      .catch((caught) => {
        if (live) {
          setMembers([]);
          setMembersError(messageForApiError(caught));
        }
      })
      .finally(() => {
        if (live) {
          setMembersLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [mode, selectedVerticalId, tasksApi, getToken]);

  const query = searchQuery.trim().toLowerCase();
  const filteredMembers = query
    ? members.filter(
        (m) =>
          m.name.toLowerCase().includes(query) ||
          m.roll_number.toLowerCase().includes(query),
      )
    : members;

  const toggleMember = (personId: number) => {
    setSelectedIds((prev) =>
      prev.includes(personId)
        ? prev.filter((id) => id !== personId)
        : [...prev, personId],
    );
  };

  const submit = async () => {
    const trimmed = description.trim();
    if (!trimmed) {
      setError(EMPTY_TASK_DESCRIPTION_MESSAGE);
      return;
    }
    if (!selectedVerticalId) {
      setError('Select a vertical.');
      return;
    }

    let assigneeIds: number[] = [];
    let count: number | null = null;
    let unlimited = false;
    if (mode === 'EXPLICIT') {
      if (selectedIds.length === 0) {
        setError('Select at least one assignee.');
        return;
      }
      assigneeIds = Array.from(new Set(selectedIds));
    } else if (peopleNeeded.trim() === '') {
      unlimited = true;
    } else {
      const parsed = Number(peopleNeeded.trim());
      if (!Number.isInteger(parsed) || parsed < 1) {
        setError(INVALID_PEOPLE_MESSAGE);
        return;
      }
      count = parsed;
    }

    setBusy(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) {
        setError('Please sign in again.');
        return;
      }
      const response = await tasksApi.create(
        token,
        {
          source_vertical_id: selectedVerticalId,
          responsible_vertical_id: selectedVerticalId,
          task_type: 'INTERNAL',
          assignment_mode: mode,
          description: trimmed,
          assignee_person_ids: mode === 'EXPLICIT' ? assigneeIds : [],
          people_needed: mode === 'OPEN' ? (count ?? undefined) : undefined,
          people_needed_unlimited: mode === 'OPEN' ? unlimited : false,
        },
        newIdempotencyKey(),
      );
      onCreated(response.task.id);
    } catch (caught) {
      setError(messageForApiError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Assign Vertical Task (FCO)</Text>
      <Text style={styles.note}>
        Heads of the selected vertical are notified and cannot edit, reassign,
        or cancel FCO-created tasks.
      </Text>

      <Text style={styles.label}>Description</Text>
      <TextInput
        accessibilityLabel="Task description"
        multiline
        onChangeText={setDescription}
        placeholder="Describe the task"
        style={[styles.input, styles.multiline]}
        value={description}
      />

      <Text style={styles.label}>Vertical</Text>
      <View style={styles.rowWrap}>
        {verticals.map((v) => (
          <View key={v.id} style={styles.chip}>
            <Button
              label={v.name}
              variant={selectedVerticalId === v.id ? 'primary' : 'secondary'}
              onPress={() => setSelectedVerticalId(v.id)}
            />
          </View>
        ))}
      </View>

      <Text style={styles.label}>Assignment mode</Text>
      <View style={styles.rowWrap}>
        <View style={styles.chip}>
          <Button
            label="Open (volunteers)"
            variant={mode === 'OPEN' ? 'primary' : 'secondary'}
            onPress={() => setMode('OPEN')}
          />
        </View>
        <View style={styles.chip}>
          <Button
            label="Explicit"
            variant={mode === 'EXPLICIT' ? 'primary' : 'secondary'}
            onPress={() => setMode('EXPLICIT')}
          />
        </View>
      </View>


      {mode === 'OPEN' ? (
        <>
          <Text style={styles.label}>People needed (blank = unlimited)</Text>
          <TextInput
            accessibilityLabel="People needed"
            keyboardType="number-pad"
            onChangeText={setPeopleNeeded}
            placeholder="Unlimited"
            style={styles.input}
            value={peopleNeeded}
          />
        </>
      ) : (
        <>
          <Text style={styles.label}>
            Assignees ({selectedIds.length} selected)
          </Text>
          <TextInput
            accessibilityLabel="Search assignees"
            testID="fco-assignee-search"
            autoCapitalize="none"
            onChangeText={setSearchQuery}
            placeholder="Search by name or roll number"
            style={styles.input}
            value={searchQuery}
          />
          {membersLoading ? (
            <Text style={styles.note}>Loading members...</Text>
          ) : membersError ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {membersError}
            </Text>
          ) : filteredMembers.length === 0 ? (
            <Text style={styles.note}>No matching eligible members.</Text>
          ) : (
            <View style={styles.pickerList}>
              {filteredMembers.map((member) => {
                const selected = selectedIds.includes(member.person_id);
                return (
                  <Pressable
                    key={member.person_id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                    testID={`fco-assignee-${member.person_id}`}
                    onPress={() => toggleMember(member.person_id)}
                    style={[
                      styles.pickerRow,
                      selected ? styles.pickerRowSelected : null,
                    ]}
                  >
                    <Text style={styles.pickerName}>
                      {selected ? '✓ ' : ''}
                      {member.name} ({member.role})
                    </Text>
                    <Text style={styles.pickerRoll}>{member.roll_number}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      )}

      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <Button label="Create task" loading={busy} onPress={submit} />
    </ScrollView>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: { padding: spacing["3xl"], backgroundColor: colors.surface },
  title: { fontSize: fontSizes["4xl"], fontWeight: fontWeights.bold, color: colors.textPrimary, marginBottom: spacing.md },
  note: { fontSize: fontSizes.sm, color: colors.textMuted, marginBottom: spacing["3xl"] },
  label: { fontSize: fontSizes.md, fontWeight: fontWeights.semibold, color: colors.textPrimary, marginTop: spacing.xl, marginBottom: spacing.sm },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  chip: { marginRight: spacing.md, marginBottom: spacing.md },
  input: {
    borderWidth: borders.standard,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    fontSize: fontSizes.base,
    color: colors.textPrimary,
    marginBottom: spacing.xl,
  },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  pickerList: {
    borderWidth: borders.standard,
    borderColor: colors.borderLight,
    borderRadius: radii.md,
    marginBottom: spacing.xl,
  },
  pickerRow: { minHeight: 48, justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    borderBottomWidth: borders.standard,
    borderBottomColor: colors.surfaceSubtle,
  },
  pickerRowSelected: {
    backgroundColor: colors.primaryLight,
  },
  pickerName: { fontSize: fontSizes.base, fontWeight: fontWeights.semibold, color: colors.textPrimary },
  pickerRoll: { fontSize: fontSizes.sm, color: colors.textMuted, marginTop: spacing.xs },
  error: { color: colors.destructive, fontSize: fontSizes.md, marginBottom: spacing.xl },
});
