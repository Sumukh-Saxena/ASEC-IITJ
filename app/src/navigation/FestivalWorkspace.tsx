import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootNavigatorProps, RootStackParamList } from './RootNavigator';
import { Person, TaskScope, VerticalSummary } from '../api/contract';
import { Button } from '../components/Button';
import { RetainedPanels, Segments, WorkspaceLayout } from '../components/WorkspaceLayout';
import { getWorkspaceTabs, normalizeRole, WorkspaceTab } from '../roles/roleConfig';
import { AdminDashboardScreen } from '../screens/AdminDashboardScreen';
import { ApprovalsScreen } from '../screens/ApprovalsScreen';
import { EscalationInboxScreen } from '../screens/CoordinationScreens';
import { FestivalAnnouncementsScreen, FestivalOverviewScreen } from '../screens/FestivalScreens';
import { HeadOverviewScreen } from '../screens/HeadOverviewScreen';
import { NotificationInboxScreen } from '../screens/NotificationInboxScreen';
import { ScreenState } from '../screens/ScreenState';
import { TeamScreen } from '../screens/TeamScreen';
import { VolunteerTasksScreen } from '../screens/VolunteerTasksScreen';
import { WorkListScreen } from '../screens/WorkListScreen';

import { PushRouteIntent } from '../push/deepLink';

const VOLUNTEER_SECTIONS = ['Assigned', 'Open'] as const;
const LEADER_SECTIONS = ['Assigned', 'Created', 'Delegated'] as const;
const INBOX_SECTIONS = ['Action required', 'Updates', 'Announcements'] as const;
const TASK_SCOPE = { Assigned: 'assigned', Created: 'created', Delegated: 'delegated' } as const;

interface Props extends Omit<RootNavigatorProps, 'state'> {
  me: Person;
  navigation: NativeStackScreenProps<RootStackParamList, 'Home'>['navigation'];
  verticals: VerticalSummary[];
  unreadCount: number | null;
  approvalCount: number | null;
  escalationCount: number | null;
  onUnreadCountChange: (count: number) => void;
  onOpenIntent: (intent: PushRouteIntent) => void;
  inboxRevision: number;
  onQueueChanged?: () => void;
}

export function FestivalWorkspace({
  me, navigation, controller, verticals, notificationsApi, tasksApi, dashboardApi,
  teamApi, festivalApi, coordinationApi, unreadCount, approvalCount, escalationCount,
  onUnreadCountChange, onOpenIntent, inboxRevision, onQueueChanged,
}: Props) {
  const styles = useThemedStyles(createStyles);
  const role = normalizeRole(me.role);
  const tabs = getWorkspaceTabs(me.role);
  const [tab, setTab] = useState<WorkspaceTab>(tabs[0]);
  const [taskSection, setTaskSection] = useState<'Assigned' | 'Open' | 'Created' | 'Delegated'>('Assigned');
  const [inboxSection, setInboxSection] = useState<(typeof INBOX_SECTIONS)[number]>('Action required');
  const [actionQueue, setActionQueue] = useState<'Approvals' | 'Leave requests' | 'Escalations'>(role === 'fco' ? 'Escalations' : 'Approvals');
  const focused = useIsFocused();
  const getToken = controller.getToken;
  const canCompose = role === 'fc' || role === 'fco';
  const canReviewApprovals = role === 'ah' || role === 'head' || role === 'admin' || role === 'fco';
  const empty = (message: string) => <ScreenState status="empty" emptyMessage={message} />;
  const hasApprovals = dashboardApi && canReviewApprovals && (role !== 'fco' || coordinationApi);
  const hasLeave = role === 'ah' && teamApi?.listLeaveRequests;
  const hasEscalations = role === 'fco' && coordinationApi;
  const countLabel = (label: string, count: number | null) => count === null ? label : `${label} (${count})`;
  const selectTask = (taskId: number, scope: TaskScope) => {
    if (scope === 'created') navigation.navigate('WorkCreatedDetail', { taskId });
    else navigation.navigate('TaskDetail', { taskId, scope });
  };
  const createRoute = role === 'fc' && festivalApi ? 'FestivalTaskCreate'
    : role === 'fco' && tasksApi && dashboardApi ? 'FcoCreateTask'
    : (role === 'head' || role === 'ah') && tasksApi && dashboardApi ? 'CreateTask'
    : null;

  const renderTasks = () => {
    const sections = role === 'volunteer' ? VOLUNTEER_SECTIONS : LEADER_SECTIONS;
    return (
      <>
        <Segments items={sections} selected={taskSection} onSelect={setTaskSection} label="Task lists" />
        <RetainedPanels items={sections} selected={taskSection} render={(section) => {
          if (role === 'volunteer' && dashboardApi) {
            return <VolunteerTasksScreen api={dashboardApi} getToken={getToken} verticals={verticals} refreshKey={inboxRevision}
              mode={section === 'Open' ? 'openTasks' : 'myTasks'}
              onSelectTask={(taskId) => navigation.navigate('TaskDetail', { taskId })} />;
          }
          if (section !== 'Open' && tasksApi && dashboardApi) {
            const scope = TASK_SCOPE[section];
            return <WorkListScreen api={tasksApi} getToken={getToken} scope={scope} verticals={verticals}
              onSelect={(taskId) => selectTask(taskId, scope)} />;
          }
          return empty('Tasks are unavailable.');
        }} />
        {createRoute && <Button label="Create Task" style={styles.footer} onPress={() => navigation.navigate(createRoute)} />}
      </>
    );
  };

  const renderInbox = () => (
    <>
      <Segments items={INBOX_SECTIONS} selected={inboxSection} onSelect={setInboxSection} label="Inbox sections" />
      <RetainedPanels items={INBOX_SECTIONS} selected={inboxSection} render={(section) => {
        if (section === 'Updates') return notificationsApi ? (
          <NotificationInboxScreen api={notificationsApi} getToken={getToken}
            onUnreadCountChange={onUnreadCountChange} onOpenIntent={onOpenIntent}
            refreshKey={inboxRevision} />
        ) : empty('Updates are unavailable.');
        if (section === 'Announcements') return festivalApi ? (
          <FestivalAnnouncementsScreen api={festivalApi} getToken={getToken} mode="feed"
            verticals={verticals} canManage={canCompose} refreshKey={inboxRevision}
            onOpenCompose={canCompose ? () => navigation.navigate('AnnouncementCompose') : undefined}
            onOpenSent={canCompose ? () => navigation.navigate('AnnouncementSent') : undefined} />
        ) : empty('Announcements are unavailable.');
        return (
          <>
            <View style={styles.queueControls}>
              {hasApprovals && (
                <Button label={countLabel('Approvals', approvalCount)} variant={actionQueue === 'Approvals' ? 'primary' : 'secondary'}
                  accessibilityState={{ selected: actionQueue === 'Approvals' }} onPress={() => setActionQueue('Approvals')} />
              )}
              {hasLeave && (
                <Button label="Leave requests" variant={actionQueue === 'Leave requests' ? 'primary' : 'secondary'}
                  accessibilityState={{ selected: actionQueue === 'Leave requests' }} onPress={() => setActionQueue('Leave requests')} />
              )}
              {hasEscalations && (
                <Button label={countLabel('Escalations', escalationCount)} variant={actionQueue === 'Escalations' ? 'primary' : 'secondary'}
                  accessibilityState={{ selected: actionQueue === 'Escalations' }} onPress={() => setActionQueue('Escalations')} />
              )}
            </View>
            {hasApprovals && dashboardApi && actionQueue === 'Approvals' ? (
              <>
                <ApprovalsScreen api={dashboardApi} getToken={getToken} pendingOnly refreshKey={inboxRevision}
                  onSelectApproval={(requestId) => navigation.navigate('ApprovalDetail', { requestId })} />
                <Button label="Approval history" variant="secondary" style={styles.footer} onPress={() => navigation.navigate('Approvals')} />
              </>
            ) : hasEscalations && coordinationApi && actionQueue === 'Escalations' ? (
              <>
                <EscalationInboxScreen api={coordinationApi} getToken={getToken} pendingOnly refreshKey={inboxRevision}
                  onOpenEscalation={(escalationId) => navigation.navigate('EscalationDetail', { escalationId })} />
                <Button label="Escalation history" variant="secondary" style={styles.footer} onPress={() => navigation.navigate('Escalations')} />
              </>
            ) : hasLeave && teamApi && actionQueue === 'Leave requests' ? (
              <TeamScreen api={teamApi} getToken={getToken} role={me.role} verticalIds={me.vertical_ids}
                verticals={verticals} leaveOnly backEnabled={false} onLeaveDecision={onQueueChanged} />
            ) : empty('No action queue is available.')}
          </>
        );
      }} />
    </>
  );

  return (
    <WorkspaceLayout items={tabs} selected={tab} onSelect={setTab} focused={focused}
      onSettings={() => navigation.navigate('Settings')} inboxCount={unreadCount}
      render={(destination, visible) => {
        if (destination === 'Tasks') return renderTasks();
        if (destination === 'Inbox') return renderInbox();
        if (destination === 'System') return dashboardApi
          ? <AdminDashboardScreen api={dashboardApi} getToken={getToken} /> : empty('System status is unavailable.');
        if (destination === 'Team') return teamApi && dashboardApi
          ? <TeamScreen api={teamApi} getToken={getToken} role={me.role} verticals={verticals} verticalIds={me.vertical_ids}
              refreshKey={inboxRevision}
              onOpenPerson={(person, verticalId, verticalName) => navigation.push('TeamPerson', { person, verticalId, verticalName })}
              backEnabled={visible && focused} onOpenLeaveRequests={role === 'ah' ? () => navigation.navigate('LeaveRequests') : undefined} /> : empty('The directory is unavailable.');
        if (role === 'head' && dashboardApi) return <HeadOverviewScreen api={dashboardApi} getToken={getToken}
          onSelectTask={(taskId) => navigation.navigate('CreatedTaskDetail', { taskId })} />;
        return (
          <>
            {role === 'fco' && coordinationApi && <View style={styles.actions}>
              <Button label="Escalations" variant="secondary" onPress={() => navigation.navigate('Escalations')} />
              <Button label="Cross-vertical coordination" variant="secondary" onPress={() => navigation.navigate('Coordination')} />
            </View>}
            {festivalApi ? <FestivalOverviewScreen api={festivalApi} getToken={getToken}
              onOpenVertical={teamApi && dashboardApi ? (verticalId) => navigation.navigate('Team', { verticalId }) : undefined} /> : empty('Overview is unavailable.')}
          </>
        );
      }} />
  );
}

const createStyles = ({ spacing }: ThemeSchema) => StyleSheet.create({
  actions: { padding: spacing['3xl'], gap: spacing.md },
  queueControls: { padding: spacing.md, gap: spacing.md, flexDirection: 'row', flexWrap: 'wrap' },
  footer: { marginHorizontal: spacing['3xl'], marginVertical: spacing.md },
});
