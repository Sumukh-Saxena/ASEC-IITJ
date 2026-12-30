import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../theme/controls';
import { newIdempotencyKey } from '../api/client';
import { Person, TaskItem, TaskScope } from '../api/contract';
import { ApiError, isApiError } from '../api/errors';
import { Button } from '../components/Button';
import { CoordinationApi } from '../coordination/coordinationApi';
import { allowedTaskActions, TasksApi } from '../tasks/tasksApi';
import { DeclineTaskPanel } from './DeclineTaskPanel';
import { EscalationPanel } from './EscalationPanel';
import { CONFLICT_REFRESHED_MESSAGE, messageForApiError } from './messages';
import { ScreenState } from './ScreenState';
import { TaskDelegationPanel } from './TaskDelegationPanel';

export interface TaskDetailScreenProps {
  taskId: number;
  api: TasksApi;
  getToken: () => Promise<string | null>;
  me?: Person | null;
  coordinationApi?: CoordinationApi;
  onDone?: () => void;
  scope?: TaskScope;
}

type ActionKind = 'accept' | 'deny' | 'claim' | 'start' | 'complete';

export function TaskDetailScreen({
  taskId,
  api,
  getToken,
  me = null,
  coordinationApi,
  onDone,
  scope,
}: TaskDetailScreenProps) {
  const styles = useThemedStyles(createStyles);
  const [task, setTask] = useState<TaskItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [completionBlock, setCompletionBlock] = useState<boolean | null>(null);
  const checksDelegation = Boolean(api.delegations && me && ['fc', 'fco', 'head', 'ah'].includes(me.role.trim().toLowerCase()));
  const [busy, setBusy] = useState(false);
  const [confirmingDeny, setConfirmingDeny] = useState(false);
  const inFlightRef = useRef(false);
  const pendingKeyRef = useRef<{ action: ActionKind; key: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      const res = scope ? await api.get(token, taskId, scope) : await api.get(token, taskId);
      setTask(res.task);
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }
  }, [api, getToken, taskId, scope]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const runAction = async (action: ActionKind) => {
    if (inFlightRef.current || (action === 'complete' && checksDelegation && completionBlock !== false)) {
      return;
    }
    inFlightRef.current = true;
    setBusy(true);
    setActionMessage(null);

    if (pendingKeyRef.current?.action !== action) {
      pendingKeyRef.current = { action, key: newIdempotencyKey() };
    }
    const idempotencyKey = pendingKeyRef.current.key;

    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      if (action === 'accept') {
        await api.setAgreement(token, taskId, 'ACCEPTED', idempotencyKey);
      } else if (action === 'deny') {
        await api.setAgreement(token, taskId, 'DENIED', idempotencyKey);
      } else if (action === 'claim') {
        await api.claim(token, taskId, idempotencyKey);
      } else if (action === 'start') {
        await api.updateStatus(token, taskId, 'IN_PROGRESS', idempotencyKey);
      } else {
        await api.updateStatus(token, taskId, 'COMPLETED', idempotencyKey);
      }
      pendingKeyRef.current = null;
      setConfirmingDeny(false);

      try {
        const refreshed = scope ? await api.get(token, taskId, scope) : await api.get(token, taskId);
        setTask(refreshed.task);
      } catch (refreshError) {
        if (
          action === 'deny' &&
          isApiError(refreshError) &&
          refreshError.kind === 'not_found'
        ) {
          onDone?.();
          return;
        }
        throw refreshError;
      }
    } catch (error) {
      if (isApiError(error) && error.kind === 'conflict') {
        pendingKeyRef.current = null;
        setConfirmingDeny(false);
        setActionMessage(CONFLICT_REFRESHED_MESSAGE);
        await load();
      } else {
        setActionMessage(messageForApiError(error));
      }
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  };

  if (loading && !task) {
    return <ScreenState status="loading" />;
  }

  if (loadError && !task) {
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

  if (!task) {
    return <ScreenState status="empty" emptyMessage="Task not found." />;
  }

  const actions = allowedTaskActions(task);
  const neededLabel = task.people_needed_unlimited
    ? 'Unlimited'
    : task.people_needed === null
      ? 'Unspecified'
      : String(task.people_needed);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.description}>{task.description}</Text>
      {task.cancellation === 'CANCELLED' && <Text style={styles.value}>Cancelled</Text>}
      {task.approval_state === 'PENDING' && <Text style={styles.value}>Awaiting approval</Text>}
      {task.approval_state === 'DENIED' && <Text style={styles.value}>Approval denied</Text>}

      <View style={styles.card}>
        <Text style={styles.label}>My Assignment</Text>
        <Text style={styles.value}>
          {task.my_assignment
            ? `${task.my_assignment.agreement} · ${task.my_assignment.work_status}`
            : 'Not assigned'}
        </Text>
        {task.assignment_mode === 'EXPLICIT' && task.my_assignment?.assigned_by ? (
          <>
            <Text style={styles.label}>ASSIGNED BY</Text>
            <Text style={styles.value}>
              {task.my_assignment.assigned_by.name}, {task.my_assignment.assigned_by.role}
            </Text>
          </>
        ) : null}
        {task.responsible_vertical_id !== null && <Text style={styles.value}>Responsible vertical {task.responsible_vertical_id}</Text>}

        {task.assignment_mode !== 'EXPLICIT' ? (
          <>
            <Text style={styles.label}>Accepted / Needed</Text>
            <Text style={styles.value}>
              {task.accepted_count} / {neededLabel}
            </Text>
          </>
        ) : null}

        <Text style={styles.label}>Completed</Text>
        <Text style={styles.value}>{task.completed_count}</Text>

      </View>

      {actionMessage ? (
        <Text style={styles.banner}>{actionMessage}</Text>
      ) : null}

      <EscalationPanel
        me={me}
        coordinationApi={coordinationApi}
        itemType="TASK"
        itemId={task.id}
        crossVertical={
          task.task_type === 'CROSS_VERTICAL' &&
          task.source_vertical_id !== task.responsible_vertical_id
        }
        live={
          task.cancellation === 'ACTIVE' &&
          !(task.accepted_count > 0 && task.completed_count >= task.accepted_count)
        }
        escalation={task.escalation}
        getToken={getToken}
        onChanged={load}
      />

      <DeclineTaskPanel
        me={me}
        task={task}
        api={api}
        getToken={getToken}
        onDeclined={onDone ?? (() => load())}
        onReload={load}
      />

      <View style={styles.buttons}>
        {actions.canDeny && !confirmingDeny ? (
          <Button
            label="Deny"
            variant="destructive"
            disabled={busy}
            onPress={() => setConfirmingDeny(true)}
          />
        ) : null}

        {actions.canDeny && confirmingDeny ? (
          <View style={styles.confirmBox}>
            <Text style={styles.confirmText}>
              Are you sure you want to deny this task?
            </Text>
            <View style={styles.confirmRow}>
              <Button
                label="Confirm deny"
                variant="destructive"
                disabled={busy}
                onPress={() => {
                  runAction('deny').catch(() => undefined);
                }}
              />
              <Button
                label="Keep task"
                variant="secondary"
                disabled={busy}
                onPress={() => setConfirmingDeny(false)}
              />
            </View>
          </View>
        ) : null}

      </View>
      {me && api.delegations ? <TaskDelegationPanel task={task} me={me} api={api.delegations} getToken={getToken} onCompletionBlock={checksDelegation ? setCompletionBlock : undefined} /> : null}
      </ScrollView>
      {(actions.canAccept || actions.canClaim || actions.canStart || actions.canComplete) && (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.footer}>
        {actions.canAccept ? (
          <Button
            testID="task-action-accept"
            label="Accept"
            loading={busy}
            onPress={() => {
              runAction('accept').catch(() => undefined);
            }}
          />
        ) : null}

        {actions.canClaim && (me === null || me.role.trim().toLowerCase() === 'volunteer') ? (
          <Button
            label="Claim"
            disabled={busy}
            onPress={() => {
              runAction('claim').catch(() => undefined);
            }}
          />
        ) : null}

        {actions.canStart ? (
          <Button
            label="Start"
            disabled={busy}
            onPress={() => {
              runAction('start').catch(() => undefined);
            }}
          />
        ) : null}

        {actions.canComplete ? (
          <Button
            label="Complete"
            disabled={busy || (checksDelegation && completionBlock !== false)}
            onPress={() => {
              runAction('complete').catch(() => undefined);
            }}
          />
        ) : null}
          {actions.canComplete && checksDelegation && completionBlock !== false && (
            <Text style={styles.label}>{completionBlock ? 'Downstream work is still open.' : 'Checking delegated work before completion.'}</Text>
          )}
        </SafeAreaView>
      )}
    </View>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, fontWeights }: ThemeSchema) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  footer: { backgroundColor: colors.raised, paddingHorizontal: spacing["3xl"], paddingVertical: spacing.md },
  container: {
    padding: spacing["4xl"],
    backgroundColor: colors.surface,
    flexGrow: 1,
  },
  description: {
    fontSize: fontSizes["4xl"],
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
    marginBottom: spacing["3xl"],
  },
  card: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing["3xl"],
    marginBottom: spacing["3xl"],
  },
  label: {
    fontSize: fontSizes.xs,
    fontWeight: fontWeights.semibold,
    color: colors.textSubtle,
    textTransform: 'uppercase',
    marginTop: spacing.md,
  },
  value: {
    fontSize: fontSizes.lg,
    color: colors.textPrimary,
    marginTop: spacing.xs,
  },
  banner: {
    backgroundColor: colors.warningLight,
    color: colors.warning,
    padding: spacing.xl,
    borderRadius: radii.md,
    marginBottom: spacing["3xl"],
    fontSize: fontSizes.md,
  },
  buttons: {
    gap: spacing.xl,
  },
  confirmBox: {
    backgroundColor: colors.destructiveLight,
    borderRadius: radii.md,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  confirmText: {
    fontSize: fontSizes.md,
    color: colors.destructiveDark,
  },
  confirmRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.lg,
  },
});
