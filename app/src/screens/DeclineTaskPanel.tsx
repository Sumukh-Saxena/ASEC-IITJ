import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../theme/controls';
import { newIdempotencyKey } from '../api/client';
import { DeclineTaskRequest, Person, TaskItem } from '../api/contract';
import { ApiError, isApiError } from '../api/errors';
import { Button } from '../components/Button';
import { canDeclineHeadTask, TasksApi } from '../tasks/tasksApi';
import {
  DECLINE_CONFLICT_MESSAGE,
  DECLINE_HELP_TEXT,
  DECLINE_REASON_REQUIRED,
  ESCALATION_REASON_TOO_LONG,
  messageForApiError,
} from './messages';

const MAX_REASON_LENGTH = 1000;

export interface DeclineTaskPanelProps {
  me?: Person | null;
  task: TaskItem;
  api: TasksApi;
  getToken: () => Promise<string | null>;
  /** Called after a successful decline. */
  onDeclined: () => Promise<void> | void;
  /** Called after a conflict so the screen can reload the latest state. */
  onReload?: () => Promise<void> | void;
}

/**
 * Head-of-responsible-vertical "Decline task" control for a live, Head-created
 * cross-vertical task while no assignee has accepted work.
 *
 * Eligibility is computed from the backend read model; the backend re-checks
 * role, involvement, task state and the creator's role on submit.
 */
export function DeclineTaskPanel({
  me,
  task,
  api,
  getToken,
  onDeclined,
  onReload,
}: DeclineTaskPanelProps) {
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlightRef = useRef(false);
  const keyRef = useRef<{ signature: string; key: string } | null>(null);

  const canDecline = canDeclineHeadTask(me ?? null, task);

  const submit = async () => {
    if (inFlightRef.current) {
      return;
    }
    const trimmed = reason.trim();
    if (!trimmed) {
      setError(DECLINE_REASON_REQUIRED);
      return;
    }
    if (trimmed.length > MAX_REASON_LENGTH) {
      setError(ESCALATION_REASON_TOO_LONG);
      return;
    }
    inFlightRef.current = true;
    setBusy(true);
    setError(null);
    const body: DeclineTaskRequest = { reason: trimmed };
    const signature = JSON.stringify({ taskId: task.id, body });
    if (keyRef.current?.signature !== signature) {
      keyRef.current = { signature, key: newIdempotencyKey() };
    }
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      await api.decline(token, task.id, body, keyRef.current.key);
      keyRef.current = null;
      setOpen(false);
      setReason('');
      await onDeclined();
    } catch (cause) {
      if (
        isApiError(cause) &&
        cause.kind !== 'network' &&
        cause.kind !== 'timeout'
      ) {
        // A request the server answered must not be replayed with the same key.
        keyRef.current = null;
      }
      if (isApiError(cause) && cause.kind === 'conflict') {
        setError(DECLINE_CONFLICT_MESSAGE);
        setOpen(false);
        await (onReload ?? onDeclined)();
      } else {
        setError(messageForApiError(cause));
      }
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  };

  if (!canDecline && error === null) {
    return null;
  }

  return (
    <View style={styles.container}>
      {error ? (
        <Text testID="decline-task-error" style={styles.error}>
          {error}
        </Text>
      ) : null}

      {canDecline && !open ? (
        <>
          <Text style={styles.help}>{DECLINE_HELP_TEXT}</Text>
          <Button
            testID="decline-task-open"
            label="Decline task"
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setError(null);
              setOpen(true);
            }}
          />
        </>
      ) : null}

      {canDecline && open ? (
        <View style={styles.form}>
          <Text style={styles.label}>Reason (required)</Text>
          <TextInput
            testID="decline-reason-input"
            accessibilityLabel="Decline reason"
            value={reason}
            onChangeText={setReason}
            maxLength={MAX_REASON_LENGTH}
            multiline
            style={styles.input}
          />
          <Text style={styles.counter}>
            {reason.trim().length}/{MAX_REASON_LENGTH}
          </Text>
          <Button
            testID="decline-task-confirm"
            label="Confirm decline"
            variant="destructive"
            loading={busy}
            onPress={() => {
              submit().catch(() => undefined);
            }}
          />
          <Button
            testID="decline-task-keep"
            label="Keep task"
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setOpen(false);
              setError(null);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: {
    backgroundColor: colors.destructiveLight,
    borderRadius: radii.md,
    padding: spacing.xl,
    marginBottom: spacing["3xl"],
    gap: spacing.md,
  },
  help: {
    color: colors.destructiveDeep,
    fontSize: fontSizes.sm,
  },
  label: {
    color: colors.textSecondary,
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.semibold,
  },
  input: {
    borderWidth: borders.standard,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    minHeight: 72,
    fontSize: fontSizes.base,
  },
  counter: {
    color: colors.textSubtle,
    fontSize: fontSizes.xs,
    alignSelf: 'flex-end',
  },
  form: {
    gap: spacing.md,
  },
  error: {
    color: colors.destructive,
  },
});
