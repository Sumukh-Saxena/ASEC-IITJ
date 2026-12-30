import { useThemedStyles, useTheme } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable, Text, TextInput } from '../theme/controls';
import { newIdempotencyKey } from '../api/client';
import {
  AhSummary,
  CreateTaskRequest,
  HeadSummary,
  Person,
  TeamMember,
  VerticalSummary,
} from '../api/contract';
import { ApiError } from '../api/errors';
import { RecipientSearch, useRecipientSearch } from '../components/RecipientSearch';
import { Button } from '../components/Button';
import { DashboardApi } from '../dashboard/dashboardApi';
import { TeamApi } from '../teamApi';
import { TasksApi } from '../tasks/tasksApi';

import { messageForApiError } from './messages';
import { ScreenState } from './ScreenState';

export interface CreateTaskScreenProps {
  me: Person;
  tasksApi: TasksApi;
  dashboardApi: DashboardApi;
  teamApi?: TeamApi;
  getToken: () => Promise<string | null>;
  onCreated: (taskId: number) => void;
}

export function CreateTaskScreen({
  me,
  tasksApi,
  dashboardApi,
  teamApi,
  getToken,
  onCreated,
}: CreateTaskScreenProps) {
  const styles = useThemedStyles(createStyles);
  const recipientSearch = useRecipientSearch();
  const { colors } = useTheme();
  const [volunteers, setVolunteers] = useState<Person[]>([]);
  const [reports, setReports] = useState<{ verticalId: number; members: TeamMember[] } | null>(null);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [reportsRetry, setReportsRetry] = useState(0);
  const [ownAhs, setOwnAhs] = useState<Person[]>([]);
  const [verticalAhs, setVerticalAhs] = useState<AhSummary[]>([]);
  const [verticalHeads, setVerticalHeads] = useState<HeadSummary[]>([]);
  const [verticals, setVerticals] = useState<VerticalSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [ahLoading, setAhLoading] = useState(false);
  const [ahError, setAhError] = useState<string | null>(null);
  const [ahRetry, setAhRetry] = useState(0);

  const [verticalId, setVerticalId] = useState<number | null>(
    me.vertical_ids[0] ?? null,
  );
  const [mode, setMode] = useState<'EXPLICIT' | 'OPEN'>('EXPLICIT');
  const [taskType, setTaskType] = useState<'INTERNAL' | 'CROSS_VERTICAL'>(
    'INTERNAL',
  );
  const [responsibleVerticalId, setResponsibleVerticalId] =
    useState<number | null>(null);
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [peopleNeeded, setPeopleNeeded] = useState('1');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const inFlightRef = useRef(false);
  const pendingRef = useRef<{ signature: string; key: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      const isHead = me.role.trim().toLowerCase() === 'head';
      const [res, verticalList] = await Promise.all([
        isHead ? dashboardApi.head(token) : dashboardApi.ah(token),
        dashboardApi.verticals(token),
      ]);
      if ('people' in res) {
        setOwnAhs(
          res.people.filter(
            (person) => person.role.trim().toLowerCase() === 'ah',
          ),
        );
        setVolunteers(
          res.people.filter(
            (person) => person.role.trim().toLowerCase() === 'volunteer',
          ),
        );
      } else {
        setOwnAhs([]);
        setVolunteers(res.volunteers);
      }
      setVerticals(verticalList.verticals);
      setResponsibleVerticalId(
        verticalList.verticals.find(
          (item) => item.id !== (me.vertical_ids[0] ?? null),
        )?.id ??
          null,
      );
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }
  }, [dashboardApi, getToken, me]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  useEffect(() => {
    if (taskType !== 'CROSS_VERTICAL' || responsibleVerticalId === null) {
      setVerticalAhs([]);
      setVerticalHeads([]);
      setAhError(null);
      setAhLoading(false);
      return;
    }
    let cancelled = false;
    const isHeadRole = me.role.trim().toLowerCase() === 'head';
    setAhLoading(true);
    setAhError(null);
    (async () => {
      try {
        const token = await getToken();
        if (!token) {
          throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
        }
        const [ahResponse, headResponse] = await Promise.all([
          dashboardApi.ahs(token, responsibleVerticalId),
          isHeadRole ? dashboardApi.heads(token, responsibleVerticalId) : null,
        ]);
        if (!cancelled) {
          setVerticalAhs(ahResponse.ahs);
          setVerticalHeads(headResponse?.heads ?? []);
        }
      } catch (error) {
        if (!cancelled) {
          setVerticalAhs([]);
          setVerticalHeads([]);
          setAhError(messageForApiError(error));
        }
      } finally {
        if (!cancelled) {
          setAhLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dashboardApi, getToken, me.role, responsibleVerticalId, taskType, ahRetry]);

  const isHead = me.role.trim().toLowerCase() === 'head';

  useEffect(() => {
    if (!teamApi || isHead || taskType !== 'INTERNAL' || mode !== 'EXPLICIT' || verticalId === null) {
      return;
    }
    let cancelled = false;
    setReportsError(null);
    (async () => {
      try {
        const token = await getToken();
        if (!token) throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
        const result = await teamApi.overview(token, verticalId);
        if (!cancelled) setReports({ verticalId, members: result.members });
      } catch (error) {
        if (!cancelled) setReportsError(messageForApiError(error));
      }
    })();
    return () => { cancelled = true; };
  }, [getToken, isHead, mode, reportsRetry, taskType, teamApi, verticalId]);

  const useScopedReports = Boolean(teamApi) && !isHead;
  const internalVolunteers = useScopedReports
    ? (reports?.verticalId === verticalId ? reports.members : [])
        .map((person) => ({ id: person.person_id, name: person.name }))
    : volunteers.filter((person) => verticalId !== null && person.vertical_ids.includes(verticalId));
  const internalAhs = ownAhs.filter((person) => verticalId !== null && person.vertical_ids.includes(verticalId));
  const receivingLeaders = [...verticalHeads, ...verticalAhs];

  const toggleVolunteer = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selectTaskType = (next: 'INTERNAL' | 'CROSS_VERTICAL') => {
    setTaskType(next);
    setSelectedIds([]);
    setValidationError(null);
    setSubmitError(null);
    if (next === 'CROSS_VERTICAL') {
      setMode('EXPLICIT');
    }
  };

  const selectVertical = (vid: number) => {
    setVerticalId(vid);
    setSelectedIds([]);
    if (responsibleVerticalId === vid) {
      setResponsibleVerticalId(
        verticals.find((item) => item.id !== vid)?.id ?? null,
      );
    }
  };

  const selectResponsibleVertical = (id: number) => {
    setResponsibleVerticalId(id);
    setSelectedIds([]);
  };

  const handleSubmit = async () => {
    if (inFlightRef.current) {
      return;
    }

    const isCrossVertical = taskType === 'CROSS_VERTICAL';
    const assignmentMode = isCrossVertical ? 'EXPLICIT' : mode;
    const trimmed = description.trim();
    if (!trimmed) {
      setValidationError('Enter a task description.');
      return;
    }
    if (verticalId === null) {
      setValidationError('Select a vertical.');
      return;
    }
    if (
      isCrossVertical &&
      (responsibleVerticalId === null || responsibleVerticalId === verticalId)
    ) {
      setValidationError('Select a different responsible vertical.');
      return;
    }
    if (assignmentMode === 'EXPLICIT' && selectedIds.length === 0) {
      const isHeadRole = me.role.trim().toLowerCase() === 'head';
      setValidationError(
        isCrossVertical
          ? isHeadRole
            ? 'Select at least one receiving Head or AH.'
            : 'Select at least one responsible AH.'
          : isHeadRole
            ? 'Select at least one assignee.'
            : 'Select at least one volunteer.',
      );
      return;
    }

    let body: CreateTaskRequest;
    if (assignmentMode === 'EXPLICIT') {
      body = {
        source_vertical_id: verticalId,
        task_type: taskType,
        assignment_mode: 'EXPLICIT',
        description: trimmed,
        assignee_person_ids: [...selectedIds].sort((a, b) => a - b),
        ...(isCrossVertical
          ? { responsible_vertical_id: responsibleVerticalId ?? undefined }
          : {}),
      };
    } else {
      const needed = Number(peopleNeeded.trim());
      if (!Number.isInteger(needed) || needed < 1) {
        setValidationError('Enter a valid number of volunteers needed.');
        return;
      }
      body = {
        source_vertical_id: verticalId,
        task_type: taskType,
        assignment_mode: 'OPEN',
        description: trimmed,
        assignee_person_ids: [],
        people_needed: needed,
      };
    }

    setValidationError(null);
    setSubmitError(null);
    setSuccessMessage(null);
    inFlightRef.current = true;
    setSubmitting(true);

    const signature = JSON.stringify(body);
    if (pendingRef.current?.signature !== signature) {
      pendingRef.current = { signature, key: newIdempotencyKey() };
    }
    const idempotencyKey = pendingRef.current.key;

    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      const res = await tasksApi.create(token, body, idempotencyKey);
      pendingRef.current = null;
      if (res.approval_state === 'PENDING') {
        setSuccessMessage('Sent for approval');
        return;
      }
      onCreated(res.task.id);
    } catch (error) {
      setSubmitError(messageForApiError(error));
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return <ScreenState status="loading" />;
  }

  if (loadError) {
    return (
      <ScreenState
        status="error"
        error={loadError}
        onRetry={() => {
          load().catch(() => undefined);
        }}
      />
    );
  }

  const isCrossVertical = taskType === 'CROSS_VERTICAL';

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.label}>Description</Text>
      <TextInput
        testID="create-task-description"
        value={description}
        onChangeText={setDescription}
        placeholder="What needs to be done?"
        multiline
        style={styles.input}
      />

      <Text style={styles.label}>Vertical</Text>
      <View style={styles.chipRow}>
        {me.vertical_ids.map((vid) => {
          const selected = verticalId === vid;
          return (
            <Pressable
              key={vid}
              testID={`vertical-chip-${vid}`}
              accessibilityRole="button"
              onPress={() => selectVertical(vid)}
              style={[styles.chip, selected ? styles.chipSelected : null]}
            >
              <Text
                style={[styles.chipText, selected ? styles.chipTextSelected : null]}
              >
                {verticals.find((item) => item.id === vid)?.name ?? `Vertical ${vid}`}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>Task type</Text>
      <View style={styles.chipRow}>
        <Pressable
          testID="task-type-same-vertical"
          accessibilityRole="button"
          onPress={() => selectTaskType('INTERNAL')}
          style={[styles.chip, taskType === 'INTERNAL' ? styles.chipSelected : null]}
        >
          <Text style={[styles.chipText, taskType === 'INTERNAL' ? styles.chipTextSelected : null]}>
            Same vertical
          </Text>
        </Pressable>
        <Pressable
          testID="task-type-another-vertical"
          accessibilityRole="button"
          onPress={() => selectTaskType('CROSS_VERTICAL')}
          style={[styles.chip, taskType === 'CROSS_VERTICAL' ? styles.chipSelected : null]}
        >
          <Text style={[styles.chipText, taskType === 'CROSS_VERTICAL' ? styles.chipTextSelected : null]}>
            Another vertical
          </Text>
        </Pressable>
      </View>
      {isCrossVertical ? (
        <>
          <Text style={styles.label}>Responsible vertical</Text>
          <View style={styles.chipRow}>
            {verticals
              .filter((item) => item.id !== verticalId)
              .map((item) => {
                const selected = responsibleVerticalId === item.id;
                return (
                  <Pressable
                    key={item.id}
                    testID={`responsible-vertical-${item.id}`}
                    accessibilityRole="button"
                    onPress={() => selectResponsibleVertical(item.id)}
                    style={[styles.chip, selected ? styles.chipSelected : null]}
                  >
                    <Text style={[styles.chipText, selected ? styles.chipTextSelected : null]}>
                      {item.name}
                    </Text>
                  </Pressable>
                );
              })}
            {verticals.filter((item) => item.id !== verticalId).length === 0 ? (
              <Text style={styles.errorText}>No other verticals available.</Text>
            ) : null}
          </View>
        </>
      ) : null}

      {!isCrossVertical ? (
        <>
          <Text style={styles.label}>Assignment mode</Text>
          <View style={styles.chipRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMode('EXPLICIT')}
              style={[styles.chip, mode === 'EXPLICIT' ? styles.chipSelected : null]}
            >
              <Text
                style={[
                  styles.chipText,
                  mode === 'EXPLICIT' ? styles.chipTextSelected : null,
                ]}
              >
                Explicit
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMode('OPEN')}
              style={[styles.chip, mode === 'OPEN' ? styles.chipSelected : null]}
            >
              <Text
                style={[
                  styles.chipText,
                  mode === 'OPEN' ? styles.chipTextSelected : null,
                ]}
              >
                Open
              </Text>
            </Pressable>
          </View>
        </>
      ) : null}


      {(isCrossVertical || mode === 'EXPLICIT') && <RecipientSearch {...recipientSearch} />}
      {isCrossVertical ? (
        <>
          <Text style={styles.label}>
            {isHead ? 'Assign to Receiving Heads or AHs' : 'Responsible AHs'}
          </Text>
          {ahLoading ? (
            <ActivityIndicator color={colors.neutral} />
          ) : (
            <View style={styles.chipRow}>
              {receivingLeaders.filter((target) => recipientSearch.matches(target.name)).map((target) => {
                const selected = selectedIds.includes(target.person_id);
                return (
                  <Pressable
                    key={target.person_id}
                    accessibilityRole="button"
                    onPress={() => toggleVolunteer(target.person_id)}
                    style={[styles.chip, selected ? styles.chipSelected : null]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selected ? styles.chipTextSelected : null,
                      ]}
                    >
                      {target.name}
                    </Text>
                  </Pressable>
                );
              })}
              {!ahLoading &&
              receivingLeaders.length === 0 ? (
                <Text style={styles.errorText}>
                  {isHead
                    ? 'No active Heads or AHs in the responsible vertical.'
                    : 'No active AHs in the responsible vertical.'}
                </Text>
              ) : null}
            </View>
          )}
          {ahError ? (
            <>
              <Text style={styles.errorText}>{ahError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setAhRetry((count) => count + 1)}
              >
                <Text style={styles.retryText}>
                  {isHead ? 'Retry receiving leaders' : 'Retry AH list'}
                </Text>
              </Pressable>
            </>
          ) : null}
        </>
      ) : mode === 'EXPLICIT' ? (
        <>
          {isHead ? (
            <>
              <Text style={styles.label}>AHs in your vertical</Text>
              <View style={styles.chipRow}>
                {internalAhs.filter((ah) => recipientSearch.matches(ah.name)).map((ah) => {
                  const selected = selectedIds.includes(ah.id);
                  return (
                    <Pressable
                      key={ah.id}
                      accessibilityRole="button"
                      onPress={() => toggleVolunteer(ah.id)}
                      style={[styles.chip, selected ? styles.chipSelected : null]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected ? styles.chipTextSelected : null,
                        ]}
                      >
                        {ah.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
          <Text style={styles.label}>Volunteers</Text>
          <View style={styles.chipRow}>
            {useScopedReports && reports?.verticalId !== verticalId && !reportsError ? (
              <ActivityIndicator color={colors.neutral} />
            ) : null}
            {useScopedReports && reportsError ? (
              <Pressable accessibilityRole="button" onPress={() => setReportsRetry((count) => count + 1)}>
                <Text style={styles.retryText}>{reportsError} Retry volunteer list.</Text>
              </Pressable>
            ) : null}
            {internalVolunteers.filter((v) => recipientSearch.matches(v.name)).map((v) => {
              const selected = selectedIds.includes(v.id);
              return (
                <Pressable
                  key={v.id}
                  accessibilityRole="button"
                  onPress={() => toggleVolunteer(v.id)}
                  style={[styles.chip, selected ? styles.chipSelected : null]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selected ? styles.chipTextSelected : null,
                    ]}
                  >
                    {v.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        <>
          <Text style={styles.label}>People needed</Text>
          <TextInput
            testID="create-task-people-needed"
            value={peopleNeeded}
            onChangeText={setPeopleNeeded}
            keyboardType="number-pad"
            style={styles.input}
          />
        </>
      )}

      {validationError ? (
        <Text style={styles.errorText}>{validationError}</Text>
      ) : null}
      {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
      {successMessage ? <Text style={styles.successText}>{successMessage}</Text> : null}

      <Button
        testID="create-task-submit"
        label="Create task"
        loading={submitting}
        onPress={() => {
          handleSubmit().catch(() => undefined);
        }}
        style={styles.submitButton}
      />
    </ScrollView>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: {
    padding: spacing["4xl"],
    backgroundColor: colors.surface,
    flexGrow: 1,
  },
  label: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.semibold,
    color: colors.textSecondary,
    marginTop: spacing["2xl"],
    marginBottom: spacing.sm,
  },
  input: {
    borderWidth: borders.standard,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.xl,
    fontSize: fontSizes.lg,
    color: colors.textPrimary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  chip: { minHeight: 48, justifyContent: 'center',
    borderWidth: borders.standard,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing["2xl"],
    backgroundColor: colors.surfaceMuted,
  },
  chipSelected: {
    backgroundColor: colors.neutral,
    borderColor: colors.neutral,
  },
  chipText: {
    color: colors.textPrimary,
    fontSize: fontSizes.md,
  },
  chipTextSelected: {
    color: colors.surface,
    fontWeight: fontWeights.semibold,
  },
  errorText: {
    color: colors.destructive,
    marginTop: spacing.xl,
    fontSize: fontSizes.md,
  },
  retryText: {
    color: colors.primary,
    marginTop: spacing.md,
    fontSize: fontSizes.md,
    fontWeight: fontWeights.semibold,
  },
  successText: {
    color: colors.success,
    marginTop: spacing.xl,
    fontSize: fontSizes.base,
    fontWeight: fontWeights.semibold,
  },
  submitButton: {
    marginTop: spacing['5xl'],
  },
});
