import { useThemedStyles, fontFamily } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useCallback, useEffect, useState } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import { Pressable, Text } from '../theme/controls';
import { PersonTaskItem, TeamMember } from '../api/contract';
import { ApiError } from '../api/errors';
import { PersonCall } from '../components/PersonCall';
import { TeamApi } from '../teamApi';
import { ScreenState } from './ScreenState';

type DirectoryEntry = { type: 'task'; task: PersonTaskItem } | { type: 'member'; member: TeamMember };

export interface TeamPersonTasksScreenProps {
  api: TeamApi;
  getToken: () => Promise<string | null>;
  person: TeamMember;
  verticalId?: number;
  verticalName?: string;
  onOpenMember: (member: TeamMember) => void;
  onBack?: () => void;
}

export function TeamPersonTasksScreen({
  api,
  getToken,
  person,
  verticalId,
  verticalName,
  onOpenMember,
  onBack,
}: TeamPersonTasksScreenProps) {
  const styles = useThemedStyles(createStyles);
  const [tasks, setTasks] = useState<PersonTaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [teamError, setTeamError] = useState<unknown>(null);
  const [teamLoading, setTeamLoading] = useState(false);
  const hasTeam = ['head', 'ah'].includes(person.role.trim().toLowerCase());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      const response = await api.tasks(token, person.person_id);
      setTasks(response.tasks);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, [api, getToken, person.person_id]);

  const loadTeam = useCallback(async () => {
    if (!hasTeam) return;
    setTeamLoading(true);
    setTeamError(null);
    try {
      const token = await getToken();
      if (!token) throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      const response = verticalId
        ? await api.members(token, person.person_id, verticalId)
        : await api.members(token, person.person_id);
      setMembers(response.members);
    } catch (caught) {
      setTeamError(caught);
    } finally {
      setTeamLoading(false);
    }
  }, [api, getToken, hasTeam, person.person_id, verticalId]);

  useEffect(() => {
    load().catch(() => undefined);
    loadTeam().catch(() => undefined);
  }, [load, loadTeam]);

  const sections: { title: string; data: DirectoryEntry[]; state: React.ReactNode }[] = [{
    title: 'Assigned tasks',
    data: error ? [] : tasks.map((task) => ({ type: 'task', task })),
    state: error ? <ScreenState status="error" error={error} onRetry={load} />
      : loading && tasks.length === 0 ? <ScreenState status="loading" />
      : tasks.length === 0 ? <ScreenState status="empty" emptyMessage="No current tasks." /> : null,
  }];
  if (hasTeam) sections.push({
    title: 'Team members',
    data: teamError ? [] : members.map((member) => ({ type: 'member', member })),
    state: teamError ? <ScreenState status="error" error={teamError} onRetry={loadTeam} />
      : teamLoading ? <ScreenState status="loading" />
      : members.length === 0 ? <Text style={styles.meta}>No active reports.</Text> : null,
  });

  return (
    <SectionList
      contentContainerStyle={styles.container}
      sections={sections}
      stickySectionHeadersEnabled={false}
      keyExtractor={(entry) => entry.type === 'task' ? `task-${entry.task.id}` : `member-${entry.member.person_id}`}
      ListHeaderComponent={(
        <>
          {onBack && <Pressable accessibilityRole="button" onPress={onBack} style={styles.memberLink}>
            <Text style={styles.back}>‹ Back to team</Text>
          </Pressable>}
          <View style={styles.personRow}>
            <View style={styles.identity}>
              <Text style={styles.heading}>{person.name}</Text>
              <Text style={styles.meta}>{[person.role, verticalName].filter(Boolean).join(' · ')}</Text>
            </View>
            <PersonCall name={person.name} phone={person.phone} />
          </View>
        </>
      )}
      renderSectionHeader={({ section }) => (
        <View>
          <Text accessibilityRole="header" style={styles.section}>{section.title}</Text>
          {section.state}
        </View>
      )}
      renderItem={({ item }) => item.type === 'task' ? (
        <View testID={`person-task-row-${item.task.id}`} style={styles.row}>
          <Text style={styles.title}>{item.task.description}</Text>
          <Text style={styles.meta}>Status: {item.task.status}</Text>
          <Text style={styles.meta}>Vertical: {item.task.vertical?.name ?? 'Festival-wide'}</Text>
          <Text style={styles.meta}>Task: {item.task.task_state}</Text>
          <Text style={styles.meta}>Assignment: {item.task.assignment_status}</Text>
        </View>
      ) : (
        <View style={[styles.row, styles.personRow]}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.member.name}`}
            style={[styles.identity, styles.memberLink]} onPress={() => onOpenMember(item.member)}>
            <Text style={styles.title}>{item.member.name}</Text>
            <Text style={styles.meta}>{item.member.role}</Text>
          </Pressable>
          <PersonCall name={item.member.name} phone={item.member.phone} />
        </View>
      )}
    />
  );
}

const createStyles = ({ colors, spacing, fontSizes, typography, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: colors.surface,
    padding: spacing["3xl"],
  },
  back: {
    color: colors.primary,
    marginBottom: spacing.xl,
    fontSize: fontSizes.lg,
  },
  heading: { fontFamily: fontFamily(typography.display),
    fontSize: fontSizes["3xl"],
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
  },
  section: { fontSize: fontSizes.lg, fontWeight: fontWeights.bold, color: colors.textPrimary, marginTop: spacing["4xl"] },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  identity: { flex: 1 },
  memberLink: { minHeight: 48, justifyContent: 'center' },
  row: {
    paddingVertical: spacing.xl,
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
    marginTop: spacing.xs,
  },
});
