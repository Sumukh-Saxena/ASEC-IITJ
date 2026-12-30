import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Pressable, Text, TextInput } from '../theme/controls';
import { newIdempotencyKey } from '../api/client';
import { Person, TaskEditRequest, TaskProgress } from '../api/contract';
import { ApiError, isApiError } from '../api/errors';
import { Button } from '../components/Button';
import { CoordinationApi } from '../coordination/coordinationApi';
import { DashboardApi } from '../dashboard/dashboardApi';
import { canManageTask, TasksApi } from '../tasks/tasksApi';

import { DeclineTaskPanel } from './DeclineTaskPanel';
import { EscalationPanel } from './EscalationPanel';
import {
  DISCARD_EDIT_CONFIRM,
  EMPTY_TASK_DESCRIPTION_MESSAGE,
  INVALID_PEOPLE_MESSAGE,
  messageForApiError,
  REASSIGN_CHOOSE_ADD,
  REASSIGN_CHOOSE_REMOVE,
  STALE_EDIT_MESSAGE,
} from './messages';
import { ScreenState } from './ScreenState';
import { TaskDelegationPanel } from './TaskDelegationPanel';

export interface AhCreatedTaskDetailScreenProps {
  taskId: number;
  dashboardApi: DashboardApi;
  tasksApi: TasksApi;
  getToken: () => Promise<string | null>;
  /** The signed-in person; only used to decide which controls are offered. */
  me?: Person | null;
  coordinationApi?: CoordinationApi;
  onCancelled?: () => void;
  createdScope?: boolean;
}

export function AhCreatedTaskDetailScreen({
  taskId,
  dashboardApi,
  tasksApi,
  getToken,
  me = null,
  coordinationApi,
  onCancelled,
  createdScope = false,
}: AhCreatedTaskDetailScreenProps) {
  const styles = useThemedStyles(createStyles);
  const [progress, setProgress] = useState<TaskProgress | null>(null);
  const [volunteers, setVolunteers] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);

  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlightRef = useRef(false);
  const cancelKeyRef = useRef<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [draftDescription, setDraftDescription] = useState('');
  const [draftPeople, setDraftPeople] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [staleEdit, setStaleEdit] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const editInFlightRef = useRef(false);
  const editKeyRef = useRef<string | null>(null);

  const [reassigning, setReassigning] = useState(false);
  const [removeId, setRemoveId] = useState<number | null>(null);
  const [addId, setAddId] = useState<number | null>(null);
  const [reassignError, setReassignError] = useState<string | null>(null);
  const [reassignBusy, setReassignBusy] = useState(false);
  const reassignInFlightRef = useRef(false);
  const reassignKeyRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      if (createdScope && tasksApi.createdProgress) {
        const result = await tasksApi.createdProgress(token, taskId);
        setProgress(result);
        const vertical = result.task.responsible_vertical_id;
        if (me?.role.trim().toLowerCase() === 'fco' && vertical !== null && tasksApi.verticalMembers) {
          const response = await tasksApi.verticalMembers(token, vertical);
          setVolunteers(response.members.map((member) => ({
            id: member.person_id, name: member.name, role: member.role, vertical_ids: [vertical],
          })));
        } else if (me?.role.trim().toLowerCase() === 'head') {
          const response = await dashboardApi.head(token);
          setVolunteers(response.people.filter((person) => ['ah', 'volunteer'].includes(person.role.trim().toLowerCase())));
        } else if (me?.role.trim().toLowerCase() === 'ah') {
          const response = await dashboardApi.ah(token);
          setVolunteers(response.volunteers);
        }
      } else if (me?.role.trim().toLowerCase() === 'head') {
        const res = await dashboardApi.head(token);
        const found = res.tasks.find((item) => item.task.id === taskId) ?? null;
        setProgress(found);
        setVolunteers(
          res.people.filter((person) => person.role.trim().toLowerCase() === 'volunteer'),
        );
      } else {
        const res = await dashboardApi.ah(token);
        const found = res.created_tasks.find((item) => item.task.id === taskId) ?? null;
        setProgress(found);
        setVolunteers(res.volunteers);
      }
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }
  }, [dashboardApi, getToken, taskId, me, tasksApi, createdScope]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const handleConfirmCancel = async () => {
    if (inFlightRef.current) {
      return;
    }
    const trimmed = reason.trim();
    if (!trimmed) {
      setActionError('Enter a cancellation reason.');
      return;
    }
    inFlightRef.current = true;
    setBusy(true);
    setActionError(null);
    if (!cancelKeyRef.current) {
      cancelKeyRef.current = newIdempotencyKey();
    }
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      await tasksApi.cancel(token, taskId, trimmed, cancelKeyRef.current);
      cancelKeyRef.current = null;
      onCancelled?.();
    } catch (error) {
      setActionError(messageForApiError(error));
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  };

  const openEdit = () => {
    const current = progress;
    if (!current) {
      return;
    }
    setDraftDescription(current.task.description);
    setDraftPeople(
      current.task.people_needed === null
        ? ''
        : String(current.task.people_needed),
    );
    setEditError(null);
    setStaleEdit(false);
    setConfirmingDiscard(false);
    editKeyRef.current = null;
    setEditing(true);
  };

  const closeEdit = () => {
    setEditing(false);
    setConfirmingDiscard(false);
    setEditError(null);
    setStaleEdit(false);
    editKeyRef.current = null;
  };

  const handleEditFailure = (error: unknown) => {
    if (isApiError(error) && error.kind !== 'network' && error.kind !== 'timeout') {
      // A request the server answered must not be replayed with the same key.
      editKeyRef.current = null;
    }
    if (isApiError(error) && error.kind === 'conflict') {
      setStaleEdit(true);
      setEditError(STALE_EDIT_MESSAGE);
      return;
    }
    setEditError(messageForApiError(error));
  };

  const applyEditResult = (task: TaskProgress['task']) => {
    setProgress((current) =>
      current === null ? current : { ...current, task },
    );
    closeEdit();
  };

  const buildEditBody = (
    current: TaskProgress,
    version: number,
  ): TaskEditRequest => {
    const body: TaskEditRequest = { expected_version: version };
    const trimmed = draftDescription.trim();
    if (trimmed !== current.task.description) {
      body.description = trimmed;
    }
    const loadedPeople =
      current.task.people_needed === null
        ? ''
        : String(current.task.people_needed);
    if (draftPeople !== loadedPeople) {
      body.people_needed = Number(draftPeople);
    }
    return body;
  };

  const validateDraft = (current: TaskProgress): TaskEditRequest | null => {
    if (draftDescription.trim() === '') {
      setEditError(EMPTY_TASK_DESCRIPTION_MESSAGE);
      return null;
    }
    const loadedPeople =
      current.task.people_needed === null
        ? ''
        : String(current.task.people_needed);
    if (draftPeople !== loadedPeople) {
      const parsed = Number(draftPeople);
      if (!Number.isInteger(parsed) || parsed < 1) {
        setEditError(INVALID_PEOPLE_MESSAGE);
        return null;
      }
    }
    return buildEditBody(current, current.task.version);
  };

  const handleSaveEdit = async () => {
    if (editInFlightRef.current || !progress) {
      return;
    }
    const body = validateDraft(progress);
    if (body === null) {
      return;
    }
    if (body.description === undefined && body.people_needed === undefined) {
      closeEdit();
      return;
    }
    editInFlightRef.current = true;
    setEditBusy(true);
    setEditError(null);
    setStaleEdit(false);
    setConfirmingDiscard(false);
    if (!editKeyRef.current) {
      editKeyRef.current = newIdempotencyKey();
    }
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      const res = await tasksApi.edit(token, taskId, body, editKeyRef.current);
      editKeyRef.current = null;
      applyEditResult(res.task);
    } catch (error) {
      handleEditFailure(error);
    } finally {
      editInFlightRef.current = false;
      setEditBusy(false);
    }
  };

  const handleReload = async () => {
    if (editInFlightRef.current) {
      return;
    }
    editInFlightRef.current = true;
    setEditBusy(true);
    setEditError(null);
    setStaleEdit(false);
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      const latest = await tasksApi.get(token, taskId);
      setProgress((current) =>
        current === null ? current : { ...current, task: latest.task },
      );
      setDraftDescription(latest.task.description);
      setDraftPeople(
        latest.task.people_needed === null
          ? ''
          : String(latest.task.people_needed),
      );
      editKeyRef.current = null;
    } catch (error) {
      handleEditFailure(error);
    } finally {
      editInFlightRef.current = false;
      setEditBusy(false);
    }
  };

  const handleApplyAgain = async () => {
    if (editInFlightRef.current || !progress) {
      return;
    }
    const body = validateDraft(progress);
    if (body === null) {
      return;
    }
    editInFlightRef.current = true;
    setEditBusy(true);
    setEditError(null);
    setStaleEdit(false);
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      const latest = await tasksApi.get(token, taskId);
      setProgress((current) =>
        current === null ? current : { ...current, task: latest.task },
      );
      editKeyRef.current = newIdempotencyKey();
      const latestBody: TaskEditRequest = {
        ...body,
        expected_version: latest.task.version,
      };
      const res = await tasksApi.edit(
        token,
        taskId,
        latestBody,
        editKeyRef.current,
      );
      editKeyRef.current = null;
      applyEditResult(res.task);
    } catch (error) {
      handleEditFailure(error);
    } finally {
      editInFlightRef.current = false;
      setEditBusy(false);
    }
  };

  const openReassign = () => {
    setRemoveId(null);
    setAddId(null);
    setReassignError(null);
    reassignKeyRef.current = null;
    setReassigning(true);
  };

  const closeReassign = () => {
    setReassigning(false);
    setRemoveId(null);
    setAddId(null);
    setReassignError(null);
    reassignKeyRef.current = null;
  };

  const handleReassign = async () => {
    if (reassignInFlightRef.current || !progress) {
      return;
    }
    if (removeId === null || addId === null) {
      return;
    }
    reassignInFlightRef.current = true;
    setReassignBusy(true);
    setReassignError(null);
    if (!reassignKeyRef.current) {
      reassignKeyRef.current = newIdempotencyKey();
    }
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      await tasksApi.reassign(
        token,
        taskId,
        {
          expected_version: progress.task.version,
          add: [addId],
          remove: [removeId],
        },
        reassignKeyRef.current,
      );
      reassignKeyRef.current = null;
      closeReassign();
      await load();
    } catch (error) {
      if (
        isApiError(error) &&
        error.kind !== 'network' &&
        error.kind !== 'timeout'
      ) {
        reassignKeyRef.current = null;
      }
      setReassignError(messageForApiError(error));
    } finally {
      reassignInFlightRef.current = false;
      setReassignBusy(false);
    }
  };

  if (loading && !progress) {
    return <ScreenState status="loading" />;
  }

  if (loadError && !progress) {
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

  if (!progress) {
    return <ScreenState status="empty" emptyMessage="Task not found." />;
  }

  const { task, assignees } = progress;
  const approvalRequest = ['PENDING', 'DENIED'].includes(task.approval_state ?? '')
    ? task.approval_request_id : null;
  const canManage = canManageTask(me, task);
  const activeAssignees = assignees.filter((assignee) => !assignee.cancelled);
  const loadedPeople =
    task.people_needed === null ? '' : String(task.people_needed);
  const dirty =
    draftDescription !== task.description || draftPeople !== loadedPeople;
  const reassignHint =
    removeId === null
      ? REASSIGN_CHOOSE_REMOVE
      : addId === null
        ? REASSIGN_CHOOSE_ADD
        : null;

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.description}>{task.description}</Text>
      <Text style={styles.summary}>
        Accepted {task.accepted_count} · Completed {task.completed_count} ·{' '}
        {task.cancellation}
        {task.approval_state === 'PENDING' ? ' · Awaiting approval' : task.approval_state === 'DENIED' ? ' · Approval denied' : ''}
      </Text>
      {task.responsible_vertical_id !== null && <Text style={styles.summary}>Responsible vertical {task.responsible_vertical_id}</Text>}
      {task.source_vertical_id !== null && task.source_vertical_id !== task.responsible_vertical_id &&
        <Text style={styles.summary}>Source vertical {task.source_vertical_id}</Text>}

      <Text style={styles.sectionTitle}>Assignees</Text>
      {assignees.length === 0 ? (
        <Text style={styles.emptyAssignees}>No assignees yet.</Text>
      ) : (
        assignees.map((assignee) => (
          <View key={assignee.person.id} style={styles.assigneeRow}>
            <Text style={styles.assigneeName}>{assignee.person.name}</Text>
            <Text style={styles.assigneeStatus}>
              {assignee.agreement} · {assignee.work_status}
              {assignee.cancelled ? ' (Cancelled)' : ''}
            </Text>
          </View>
        ))
      )}

      {me && tasksApi.delegations ? <TaskDelegationPanel task={task} me={me} api={tasksApi.delegations} getToken={getToken} /> : null}

      <EscalationPanel
        me={me}
        coordinationApi={coordinationApi}
        itemType={approvalRequest ? 'APPROVAL_REQUEST' : 'TASK'}
        itemId={approvalRequest ?? task.id}
        crossVertical={
          task.task_type === 'CROSS_VERTICAL' &&
          task.source_vertical_id !== task.responsible_vertical_id
        }
        live={
          Boolean(task.declined) || (task.cancellation === 'ACTIVE' &&
          (Boolean(approvalRequest) || !(task.accepted_count > 0 && task.completed_count >= task.accepted_count)))
        }
        escalation={task.escalation}
        getToken={getToken}
        onChanged={load}
      />

      <DeclineTaskPanel
        me={me}
        task={task}
        api={tasksApi}
        getToken={getToken}
        onDeclined={onCancelled ?? load}
        onReload={load}
      />

      {canManage && task.task_type !== 'FESTIVAL' && !editing && !reassigning ? (
        <View style={styles.actionRow}>
          <Button
            testID="edit-task-open"
            label="Edit task"
            variant="secondary"
            onPress={openEdit}
          />
          <Button
            testID="reassign-open"
            label="Reassign"
            variant="secondary"
            onPress={openReassign}
          />
        </View>
      ) : null}

      {canManage && editing ? (
        <View style={styles.editBox}>
          <Text style={styles.confirmTitle}>Edit task</Text>
          <TextInput
            testID="edit-task-description"
            value={draftDescription}
            onChangeText={setDraftDescription}
            placeholder="Task description"
            style={styles.input}
          />
          {task.assignment_mode === 'OPEN' && !task.people_needed_unlimited ? (
            <TextInput
              testID="edit-task-people-needed"
              value={draftPeople}
              onChangeText={setDraftPeople}
              placeholder="People needed"
              keyboardType="number-pad"
              style={styles.input}
            />
          ) : null}

          {editError ? <Text style={styles.errorText}>{editError}</Text> : null}

          {staleEdit ? (
            <View style={styles.actionRow}>
              <Button
                testID="edit-task-reload"
                label="Reload"
                variant="secondary"
                onPress={() => {
                  handleReload().catch(() => undefined);
                }}
              />
              <Button
                testID="edit-task-apply-again"
                label="Apply my changes again"
                disabled={editBusy}
                onPress={() => {
                  handleApplyAgain().catch(() => undefined);
                }}
              />
            </View>
          ) : null}

          <View style={styles.actionRow}>
            <Button
              testID="edit-task-save"
              label={editBusy ? 'Saving...' : 'Save'}
              disabled={editBusy}
              onPress={() => {
                handleSaveEdit().catch(() => undefined);
              }}
            />
            <Button
              testID="edit-task-discard"
              label="Discard"
              variant="secondary"
              disabled={editBusy}
              onPress={() => {
                if (dirty) {
                  setConfirmingDiscard(true);
                } else {
                  closeEdit();
                }
              }}
            />
          </View>

          {confirmingDiscard ? (
            <View style={styles.confirmBox}>
              <Text style={styles.confirmTitle}>{DISCARD_EDIT_CONFIRM}</Text>
              <Button
                testID="edit-task-discard-confirm"
                label="Discard changes"
                variant="destructive"
                onPress={closeEdit}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {canManage && reassigning ? (
        <View style={styles.editBox}>
          <Text style={styles.confirmTitle}>Reassign</Text>
          <Text style={styles.sectionTitle}>Person to replace</Text>
          {activeAssignees.length === 0 ? (
            <Text style={styles.emptyAssignees}>No active assignees.</Text>
          ) : (
            activeAssignees.map((assignee) => (
              <Pressable
                key={assignee.person.id}
                accessibilityRole="button"
                testID={`reassign-remove-${assignee.person.id}`}
                onPress={() => {
                  setRemoveId(assignee.person.id);
                  if (addId === assignee.person.id) {
                    setAddId(null);
                  }
                }}
                style={[
                  styles.choiceRow,
                  removeId === assignee.person.id ? styles.choiceSelected : null,
                ]}
              >
                <Text style={styles.choiceText}>{assignee.person.name}</Text>
              </Pressable>
            ))
          )}

          <Text style={styles.sectionTitle}>Replacement volunteer</Text>
          {volunteers.length === 0 ? (
            <Text style={styles.emptyAssignees}>No volunteers available.</Text>
          ) : (
            volunteers.map((volunteer) => (
              <Pressable
                key={volunteer.id}
                accessibilityRole="button"
                testID={`reassign-add-${volunteer.id}`}
                onPress={() => {
                  setAddId(volunteer.id);
                  if (removeId === volunteer.id) {
                    setRemoveId(null);
                  }
                }}
                style={[
                  styles.choiceRow,
                  addId === volunteer.id ? styles.choiceSelected : null,
                ]}
              >
                <Text style={styles.choiceText}>{volunteer.name}</Text>
              </Pressable>
            ))
          )}

          {reassignHint ? (
            <Text style={styles.hintText}>{reassignHint}</Text>
          ) : null}
          {reassignError ? (
            <Text style={styles.errorText}>{reassignError}</Text>
          ) : null}

          <View style={styles.actionRow}>
            <Button
              testID="reassign-confirm"
              label={reassignBusy ? 'Reassigning...' : 'Reassign'}
              disabled={reassignBusy}
              onPress={() => {
                handleReassign().catch(() => undefined);
              }}
            />
            <Button
              label="Close"
              variant="secondary"
              disabled={reassignBusy}
              onPress={closeReassign}
            />
          </View>
        </View>
      ) : null}

      {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}

      {task.cancellation === 'ACTIVE' && !confirmingCancel ? (
        <Button
          label="Cancel task"
          variant="destructive"
          disabled={busy}
          onPress={() => setConfirmingCancel(true)}
          style={styles.cancelAction}
        />
      ) : null}

      {task.cancellation === 'ACTIVE' && confirmingCancel ? (
        <View style={styles.confirmBox}>
          <Text style={styles.confirmTitle}>Cancel this task?</Text>
          <TextInput
            testID="cancel-reason-input"
            value={reason}
            onChangeText={setReason}
            placeholder="Reason for cancellation"
            style={styles.input}
          />
          <View style={styles.confirmRow}>
            <Button
              label="Confirm cancel"
              variant="destructive"
              disabled={busy}
              onPress={() => {
                handleConfirmCancel().catch(() => undefined);
              }}
            />
            <Button
              label="Keep task"
              variant="secondary"
              disabled={busy}
              onPress={() => setConfirmingCancel(false)}
            />
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: {
    padding: spacing["4xl"],
    backgroundColor: colors.surface,
    flexGrow: 1,
  },
  description: {
    fontSize: fontSizes["4xl"],
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  summary: {
    fontSize: fontSizes.md,
    color: colors.textMuted,
    marginBottom: spacing["4xl"],
  },
  sectionTitle: {
    fontSize: fontSizes.md,
    fontWeight: fontWeights.bold,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    marginBottom: spacing.lg,
    marginTop: spacing.xl,
  },
  emptyAssignees: {
    fontSize: fontSizes.md,
    color: colors.textSubtle,
    marginBottom: spacing["3xl"],
  },
  assigneeRow: {
    paddingVertical: spacing.lg,
    borderBottomWidth: borders.standard,
    borderBottomColor: colors.borderLight,
  },
  assigneeName: {
    fontSize: fontSizes.lg,
    fontWeight: fontWeights.semibold,
    color: colors.textPrimary,
  },
  assigneeStatus: {
    fontSize: fontSizes.sm,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  errorText: {
    color: colors.destructive,
    marginTop: spacing.xl,
    fontSize: fontSizes.md,
  },
  hintText: {
    color: colors.warning,
    marginTop: spacing.xl,
    fontSize: fontSizes.md,
  },
  cancelAction: {
    marginTop: spacing['4xl'],
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.lg,
  },
  choiceRow: {
    borderWidth: borders.standard,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.md,
    backgroundColor: colors.surface,
  },
  choiceSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  choiceText: {
    fontSize: fontSizes.base,
    color: colors.textPrimary,
  },
  editBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing.xl,
    marginTop: spacing["3xl"],
  },
  confirmBox: {
    backgroundColor: colors.destructiveLight,
    borderRadius: radii.md,
    padding: spacing.xl,
    marginTop: spacing["3xl"],
  },
  confirmTitle: {
    fontSize: fontSizes.md,
    fontWeight: fontWeights.semibold,
    color: colors.destructiveDark,
    marginBottom: spacing.md,
  },
  input: {
    borderWidth: borders.standard,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    fontSize: fontSizes.base,
    marginBottom: spacing.md,
  },
  confirmRow: {
    flexDirection: 'row',
    gap: spacing.lg,
  },
});
