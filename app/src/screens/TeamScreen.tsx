import { useThemedStyles, fontFamily } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, FlatList, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable, Text, TextInput } from '../theme/controls';
import { TeamMember, VerticalSummary } from '../api/contract';
import { ApiError } from '../api/errors';
import { Button } from '../components/Button';
import { PersonCall } from '../components/PersonCall';
import { LeaveRequestItem, TeamApi } from '../teamApi';
import { messageForApiError } from './messages';
import { ScreenState } from './ScreenState';
import { TeamPersonTasksScreen } from './TeamPersonTasksScreen';

export function TeamScreen({
  api,
  getToken,
  role,
  verticalIds = [],
  verticals = [],
  initialVerticalId,
  backEnabled = true,
  leaveOnly = false,
  onLeaveDecision,
  onOpenLeaveRequests,
  onOpenPerson,
  refreshKey,
}: {
  api: TeamApi;
  getToken: () => Promise<string | null>;
  role: string;
  verticalIds?: number[];
  verticals?: VerticalSummary[];
  initialVerticalId?: number;
  backEnabled?: boolean;
  leaveOnly?: boolean;
  onLeaveDecision?: () => void;
  onOpenLeaveRequests?: () => void;
  onOpenPerson?: (person: TeamMember, verticalId?: number, verticalName?: string) => void;
  refreshKey?: number;
}) {
  const styles = useThemedStyles(createStyles);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestItem[]>([]);
  const [path, setPath] = useState<TeamMember[]>([]);
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [memberActionsId, setMemberActionsId] = useState<number | null>(null);
  const loadVersion = useRef(0);
  const mutation = useRef(false);
  const selectedPerson = path[path.length - 1];
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const verticalNameById = new Map<number, string>(
    verticals.map((v) => [v.id, v.name]),
  );
  const verticalLabel = (vid: number) =>
    verticalNameById.get(vid) ?? `Vertical ${vid}`;

  const [newName, setNewName] = useState('');
  const [newRoll, setNewRoll] = useState('');
  const [selectedVerticalId, setSelectedVerticalId] = useState<number>(
    initialVerticalId ?? verticalIds[0] ?? 0,
  );
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const isHead = role.trim().toLowerCase() === 'head';
  const isAh = role.trim().toLowerCase() === 'ah';
  const isOrg = ['fc', 'fco'].includes(role.trim().toLowerCase());
  const directoryVertical = selectedVerticalId || (isOrg ? verticals[0]?.id : undefined);

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      if (leaveOnly && isAh && api.listLeaveRequests) {
        const response = await api.listLeaveRequests(token);
        if (version === loadVersion.current) setLeaveRequests(response.leave_requests);
      } else {
        const response = directoryVertical
          ? await api.overview(token, directoryVertical)
          : await api.overview(token);
        if (version === loadVersion.current) setMembers(response.members);
      }
    } catch (caught) {
      if (version === loadVersion.current) setError(caught);
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [api, getToken, isAh, directoryVertical, leaveOnly]);

  useEffect(() => {
    load().catch(() => undefined);
    return () => { loadVersion.current += 1; };
  }, [load, refreshKey]);

  useEffect(() => {
    if (!backEnabled || !selectedPerson) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setPath((previous) => previous.slice(0, -1));
      return true;
    });
    return () => subscription.remove();
  }, [backEnabled, selectedPerson]);

  const handleAddVolunteer = async () => {
    if (!api.addVolunteer) return;
    const name = newName.trim();
    const roll = newRoll.trim();
    if (!name || !roll) {
      setActionMessage('Enter both name and roll number.');
      return;
    }
    if (/\s/.test(roll) || roll.includes('@')) {
      setActionMessage('Roll number cannot contain spaces or @.');
      return;
    }
    const vid = selectedVerticalId || verticalIds[0] || 0;
    if (!vid) {
      setActionMessage('No vertical available.');
      return;
    }
    if (mutation.current) return;
    mutation.current = true;
    setActionBusy(true);
    setActionMessage(null);
    try {
      const token = await getToken();
      if (!token) throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      const res = await api.addVolunteer(token, {
        vertical_id: vid,
        name,
        roll_number: roll,
      });
      setNewName('');
      setNewRoll('');
      setAdding(false);
      setActionMessage(
        res.attached_existing
          ? `Attached existing volunteer: ${res.name}`
          : `Added volunteer: ${res.name}`,
      );
      await load();
    } catch (caught) {
      setActionMessage(messageForApiError(caught));
    } finally {
      mutation.current = false;
      setActionBusy(false);
    }
  };

  const handleRemoveVolunteer = async (personId: number) => {
    if (!api.removeVolunteer) return;
    const vid = selectedVerticalId || verticalIds[0] || 0;
    if (!vid) return;
    if (mutation.current) return;
    mutation.current = true;
    setActionBusy(true);
    setActionMessage(null);
    try {
      const token = await getToken();
      if (!token) throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      await api.removeVolunteer(token, personId, vid);
      setConfirmRemoveId(null);
      setMemberActionsId(null);
      setActionMessage('Volunteer removed from vertical.');
      await load();
    } catch (caught) {
      setActionMessage(messageForApiError(caught));
    } finally {
      mutation.current = false;
      setActionBusy(false);
    }
  };

  const handleDecideLeave = async (
    requestId: number,
    decision: 'APPROVED' | 'DECLINED',
  ) => {
    if (!api.decideLeaveRequest) return;
    if (mutation.current) return;
    mutation.current = true;
    setActionBusy(true);
    setActionMessage(null);
    try {
      const token = await getToken();
      if (!token) throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      await api.decideLeaveRequest(token, requestId, decision);
      onLeaveDecision?.();
      setActionMessage(`Leave request ${decision.toLowerCase()}.`);
      await load();
    } catch (caught) {
      setActionMessage(messageForApiError(caught));
    } finally {
      mutation.current = false;
      setActionBusy(false);
    }
  };

  if (selectedPerson) {
    return (
      <TeamPersonTasksScreen
        key={selectedPerson.person_id}
        api={api}
        getToken={getToken}
        person={selectedPerson}
        verticalId={directoryVertical}
        verticalName={directoryVertical ? verticalLabel(directoryVertical) : undefined}
        onOpenMember={(member) => setPath((previous) => [...previous, member])}
        onBack={() => setPath((previous) => previous.slice(0, -1))}
      />
    );
  }
  if (loading) return <ScreenState status="loading" />;
  if (error) {
    return (
      <ScreenState
        status="error"
        error={error}
        onRetry={() => load().catch(() => undefined)}
      />
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>
        {leaveOnly ? 'Pending leave requests' : isOrg ? 'Organization directory' : isHead ? 'AHs in your vertical' : 'Your volunteers'}
      </Text>
      {!leaveOnly && (isOrg || verticalIds.length > 1) ? (
        <View style={styles.rowWrap}>
          {verticals.filter((vertical) => isOrg || verticalIds.includes(vertical.id)).map((vertical) => (
            <Button
              key={vertical.id}
              label={vertical.name}
              variant={directoryVertical === vertical.id ? 'primary' : 'secondary'}
              onPress={() => { setSearch(''); setMemberActionsId(null); setConfirmRemoveId(null); setSelectedVerticalId(vertical.id); }}
            />
          ))}
        </View>
      ) : null}

      {!leaveOnly && isAh && api.addVolunteer && (
        <Button label="Add Volunteer" variant="secondary" onPress={() => { setActionMessage(null); setAdding(true); }} />
      )}
      {!leaveOnly && isAh && onOpenLeaveRequests && (
        <Button label="Leave requests" variant="secondary" onPress={onOpenLeaveRequests} />
      )}
      {!leaveOnly && <TextInput accessibilityLabel="Search loaded team members" placeholder="Search team"
        style={styles.input} value={search} onChangeText={setSearch} />}
      {!adding && actionMessage && <Text style={styles.actionMsg} accessibilityRole="alert">{actionMessage}</Text>}
      {adding ? (
        <Modal onRequestClose={() => { if (!actionBusy) setAdding(false); }}>
        <ScrollView style={styles.container} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.addCard}>
          <Text style={styles.cardTitle}>Add volunteer</Text>
          <TextInput
            accessibilityLabel="Volunteer name"
            placeholder="Name"
            style={styles.input}
            value={newName}
            onChangeText={setNewName}
          />
          <TextInput
            accessibilityLabel="Volunteer roll number"
            autoCapitalize="none"
            placeholder="Roll number"
            style={styles.input}
            value={newRoll}
            onChangeText={setNewRoll}
          />
          <Button
            label="Add volunteer"
            loading={actionBusy}
            onPress={() => handleAddVolunteer().catch(() => undefined)}
          />
          {actionMessage ? (
            <Text style={styles.actionMsg}>{actionMessage}</Text>
          ) : null}
          <Button label="Back to Team" variant="secondary" disabled={actionBusy} onPress={() => setAdding(false)} />
        </ScrollView>
        </Modal>
      ) : null}

      {leaveOnly && leaveRequests.some((req) => req.status === 'PENDING') ? (
        <ScrollView contentContainerStyle={styles.addCard}>
          {leaveRequests.filter((req) => req.status === 'PENDING').map((req) => (
            <View key={req.id} style={styles.leaveRow}>
              <Text style={styles.name}>
                {req.person_name} — {req.vertical_name}
              </Text>
              {req.reason ? <Text style={styles.meta}>{req.reason}</Text> : null}
              <View style={styles.rowWrap}>
                <Button
                  label="Approve"
                  loading={actionBusy}
                  testID={`leave-approve-${req.id}`}
                  onPress={() =>
                    handleDecideLeave(req.id, 'APPROVED').catch(() => undefined)
                  }
                />
                <Button
                  variant="secondary"
                  label="Decline"
                  loading={actionBusy}
                  testID={`leave-decline-${req.id}`}
                  onPress={() =>
                    handleDecideLeave(req.id, 'DECLINED').catch(() => undefined)
                  }
                />
              </View>
            </View>
          ))}
        </ScrollView>
      ) : null}

      {leaveOnly ? (leaveRequests.some((req) => req.status === 'PENDING') ? null : (
        <ScreenState status="empty" emptyMessage="No pending leave requests." />
      )) : members.length === 0 ? (
        <ScreenState
          status="empty"
          emptyMessage="No active team members."
        />
      ) : (
        <FlatList
          data={members.filter((member) => [member.name, member.role].some((value) =>
            value.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())))}
          ListEmptyComponent={<ScreenState status="empty" emptyMessage="No matching team members." />}
          refreshing={loading}
          onRefresh={load}
          keyExtractor={(item) => String(item.person_id)}
          renderItem={({ item }) => (
              <View style={styles.row}>
                <View style={styles.memberRow}>
                  <Pressable style={styles.memberLink} accessibilityRole="button" onPress={() => {
                    if (onOpenPerson) onOpenPerson(item, directoryVertical, directoryVertical ? verticalLabel(directoryVertical) : undefined);
                    else setPath([item]);
                  }}>
                    <Text style={styles.name}>{item.name}</Text>
                    <Text style={styles.role}>{item.role}</Text>
                    {item.google_display_name ? (
                      <Text style={styles.meta}>Google: {item.google_display_name}</Text>
                    ) : null}
                  </Pressable>
                  <PersonCall name={item.name} phone={item.phone} testID={`call-member-${item.person_id}`} />
                </View>
                <View style={styles.rowWrap}>
                  {isAh && api.removeVolunteer && memberActionsId !== item.person_id && (
                    <Button variant="secondary" label="More" accessibilityLabel={`Actions for ${item.name}`} onPress={() => setMemberActionsId(item.person_id)} />
                  )}
                  {isAh && api.removeVolunteer && memberActionsId === item.person_id ? (
                    confirmRemoveId === item.person_id ? (
                      <View style={styles.rowWrap}>
                        <Button
                          variant="destructive"
                          label="Confirm remove"
                          loading={actionBusy}
                          testID={`confirm-remove-volunteer-${item.person_id}`}
                          onPress={() =>
                            handleRemoveVolunteer(item.person_id).catch(
                              () => undefined,
                            )
                          }
                        />
                        <Button
                          variant="secondary"
                          label="Cancel"
                          testID={`cancel-remove-volunteer-${item.person_id}`}
                          onPress={() => setConfirmRemoveId(null)}
                        />
                      </View>
                    ) : (
                      <Button
                        variant="destructive"
                        label="Remove"
                        testID={`remove-volunteer-${item.person_id}`}
                        onPress={() => setConfirmRemoveId(item.person_id)}
                      />
                    )
                  ) : null}
                </View>
              </View>
          )}
        />
      )}
    </View>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, typography, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface, padding: spacing["3xl"] },
  memberLink: { flex: 1, minHeight: 48, justifyContent: 'center' },
  heading: { fontFamily: fontFamily(typography.display), fontSize: fontSizes["3xl"], fontWeight: fontWeights.bold, marginBottom: spacing.xl, color: colors.textPrimary },
  addCard: {
    borderWidth: borders.standard,
    borderColor: colors.borderLight,
    borderRadius: radii.md,
    padding: spacing.xl,
    marginBottom: spacing.xl,
    gap: spacing.md,
  },
  cardTitle: { fontSize: fontSizes.base, fontWeight: fontWeights.bold, color: colors.textPrimary },
  input: {
    borderWidth: borders.standard,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: fontSizes.md,
    color: colors.textPrimary,
  },
  actionMsg: { fontSize: fontSizes.sm, color: colors.primary },
  leaveRow: { paddingVertical: spacing.md, borderTopWidth: borders.standard, borderTopColor: colors.surfaceSubtle, gap: spacing.sm },
  row: { paddingVertical: spacing["2xl"], borderBottomWidth: borders.standard, borderBottomColor: colors.borderLight },
  memberRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.md },
  name: { fontSize: fontSizes.lg, color: colors.textPrimary },
  role: { color: colors.textSubtle, marginTop: spacing.xs },
  meta: { color: colors.textMuted, fontSize: fontSizes.sm, marginTop: spacing.xs },
});
