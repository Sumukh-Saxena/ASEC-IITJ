import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DarkTheme,
  DefaultTheme,
  LinkingOptions,
  NavigationContainer,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SessionController, SessionState } from '../auth/sessionController';
import { canNavigateLegacyWorkScreens } from '../roles/roleConfig';
import { DashboardApi } from '../dashboard/dashboardApi';
import { NotificationsApi } from '../notifications/notificationsApi';
import { dispatchPushIntent, PushRouteIntent } from '../push/deepLink';
import { PushController } from '../push/pushController';
import { FestivalWorkspace } from './FestivalWorkspace';
import { AhCreatedTaskDetailScreen } from '../screens/AhCreatedTaskDetailScreen';
import { AdminDashboardScreen } from '../screens/AdminDashboardScreen';
import { AhCreatedTasksScreen } from '../screens/AhCreatedTasksScreen';
import { ApprovalDetailScreen } from '../screens/ApprovalDetailScreen';
import { ApprovalsScreen } from '../screens/ApprovalsScreen';
import { CreateFcoTaskScreen } from '../screens/CreateFcoTaskScreen';
import { ConnectDiscordScreen } from '../screens/ConnectDiscordScreen';
import { PhoneOnboardingScreen } from '../screens/PhoneOnboardingScreen';
import { getGoogleIdToken } from '../auth/googleSignIn';
import { CreateTaskScreen } from '../screens/CreateTaskScreen';
import { HeadOverviewScreen } from '../screens/HeadOverviewScreen';
import { LoadingScreen } from '../screens/LoadingScreen';
import { NotificationInboxScreen } from '../screens/NotificationInboxScreen';
import { TeamScreen } from '../screens/TeamScreen';
import { TeamPersonTasksScreen } from '../screens/TeamPersonTasksScreen';
import { RestoreErrorScreen } from '../screens/RestoreErrorScreen';
import { SignInFlow } from '../screens/SignInFlow';
import { DebugIdentityScreen } from '../screens/DebugIdentityScreen';
import { ANDROID_CONFIG } from '../config';
import { PrivacyConsentScreen } from '../screens/PrivacyConsentScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { AppearanceScreen, DevelopersLogScreen } from '../screens/AppearanceScreen';
import { useTheme } from '../theme/ThemeProvider';
import { festivalAppearance } from '../theme/festivalAppearance';
import { TaskDetailScreen } from '../screens/TaskDetailScreen';
import { WorkListScreen } from '../screens/WorkListScreen';
import { VolunteerTasksScreen } from '../screens/VolunteerTasksScreen';
import { TasksApi } from '../tasks/tasksApi';
import { TeamApi } from '../teamApi';
import { FestivalApi } from '../festival/festivalApi';
import { CoordinationApi } from '../coordination/coordinationApi';
import { TaskScope, TeamMember, VerticalSummary } from '../api/contract';
import {
  CoordinationScreen,
  CoordinationTaskDetailScreen,
  EscalationDetailScreen,
  EscalationInboxScreen,
} from '../screens/CoordinationScreens';
import {
  AhContactLookupScreen,
  FestivalAnnouncementsScreen,
  FestivalHeadsDirectoryScreen,
  FestivalOverviewScreen,
  FestivalTaskCreateScreen,
  FestivalTaskDetailScreen,
  FestivalTaskListScreen,
} from '../screens/FestivalScreens';

export type RootStackParamList = {
  SignIn: undefined;
  Home: undefined;
  Settings: undefined;
  Appearance: undefined;
  DevelopersLog: undefined;
  Notifications: { bannerMessage?: string } | undefined;
  MyTasks: undefined;
  OpenTasks: undefined;
  TaskDetail: { taskId: number; scope?: TaskScope };
  WorkList: { scope: TaskScope };
  WorkCreatedDetail: { taskId: number };
  CreatedTasks: undefined;
  CreateTask: undefined;
  FcoCreateTask: undefined;
  ConnectDiscordOnboarding: undefined;
  PhoneOnboarding: undefined;
  ConnectDiscord: undefined;
  CreatedTaskDetail: { taskId: number };
  Approvals: undefined;
  ApprovalDetail: { requestId: number };
  Team: { verticalId?: number; verticalIds?: number[] } | undefined;
  TeamPerson: { person: TeamMember; verticalId?: number; verticalName?: string };
  LeaveRequests: undefined;
  HeadOverview: undefined;
  AdminDashboard: undefined;
  RestoreError: undefined;
  PrivacyConsent: undefined;
  PrivacyConsentError: undefined;
  FestivalOverview: undefined;
  FestivalHeads: { verticalIds?: number[] } | undefined;
  AhContacts: { verticalId?: number } | undefined;
  Announcements: undefined;
  AnnouncementCompose: undefined;
  AnnouncementSent: undefined;
  FestivalTasks: undefined;
  FestivalTaskCreate: undefined;
  FestivalTaskDetail: {
    taskId: number;
    mode: 'assignedByMe' | 'assignedToMe';
  };
  AssignedFestivalTasks: undefined;
  Coordination: undefined;
  CoordinationTaskDetail: { taskId: number };
  Escalations: undefined;
  EscalationDetail: { escalationId: number };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export interface RootNavigatorProps {
  controller: SessionController;
  state: SessionState;
  /** Optional: only the signed-in screen reads push state. */
  push?: PushController;
  notificationsApi?: NotificationsApi;
  tasksApi?: TasksApi;
  dashboardApi?: DashboardApi;
  teamApi?: TeamApi;
  festivalApi?: FestivalApi;
  coordinationApi?: CoordinationApi;
  notificationRevision?: number;
  browser?: {
    startSignIn: () => Promise<void>;
    signInMessage?: string;
    linking: LinkingOptions<RootStackParamList>;
    notificationSettings: React.ReactNode;
  };
}

export function RootNavigator({
  controller,
  state,
  push,
  notificationsApi,
  tasksApi,
  dashboardApi,
  teamApi,
  festivalApi,
  coordinationApi,
  notificationRevision,
  browser,
}: RootNavigatorProps) {
  const theme = useTheme();
  const navigationTheme = theme.appearance === 'dark' ? DarkTheme : DefaultTheme;
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const [approvalCount, setApprovalCount] = useState<number | null>(null);
  const [escalationCount, setEscalationCount] = useState<number | null>(null);
  const [inboxRevision, setInboxRevision] = useState(0);
  useEffect(() => {
    if (notificationRevision) setInboxRevision((revision) => revision + 1);
  }, [notificationRevision]);
  const [sentAnnouncementsVersion, setSentAnnouncementsVersion] = useState(0);
  const [verticals, setVerticals] = useState<VerticalSummary[]>([]);
  const [discordSkippedFor, setDiscordSkippedFor] = useState<number | null>(null);
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const pendingIntentRef = useRef<PushRouteIntent | null>(null);
  const signedInRole = state.status === 'signedIn' ? state.me.role : null;
  const signedInId = state.status === 'signedIn' ? state.me.id : null;
  const discordSkipped = signedInId !== null && discordSkippedFor === signedInId;
  const workspaceReady = state.status === 'signedIn' &&
    (discordSkipped || state.me.discord_linked !== false) &&
    (signedInRole?.trim().toLowerCase() !== 'volunteer' || Boolean(state.me.phone));
  const canManageAnnouncements =
    signedInRole !== null &&
    ['fc', 'fco'].includes(signedInRole.trim().toLowerCase());
  const isAdmin =
    signedInRole !== null && signedInRole.trim().toLowerCase() === 'admin';

  useEffect(() => {
    if (state.status === 'signedOut') {
      setDiscordSkippedFor(null);
      setVerticals([]);
      pendingIntentRef.current = null;
    }
  }, [state.status]);

  useEffect(() => {
    if (state.status !== 'signedIn' || !dashboardApi) {
      return undefined;
    }
    let live = true;
    controller
      .getToken()
      .then(async (token) => {
        if (!token) {
          return;
        }
        const result = await dashboardApi.verticals(token);
        if (live) {
          setVerticals(result.verticals);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [state.status, signedInId, controller, dashboardApi]);

  const flushIntent = useCallback(
    (intent: PushRouteIntent) => {
      if (!workspaceReady || !navigationRef.isReady()) {
        pendingIntentRef.current = intent;
        return;
      }
      dispatchPushIntent(intent, (screen, params) => {
        if (
          screen === 'TaskDetail' &&
          signedInRole !== null &&
          tasksApi &&
          params?.taskId
        ) {
          navigationRef.navigate('TaskDetail', { taskId: params.taskId });
        } else if (
          screen === 'FestivalTaskDetail' &&
          signedInRole !== null &&
          ['fc', 'fco', 'head'].includes(signedInRole.trim().toLowerCase()) &&
          festivalApi &&
          params?.taskId &&
          params.mode
        ) {
          navigationRef.navigate('FestivalTaskDetail', {
            taskId: params.taskId,
            mode: params.mode,
          });
        } else if (
          screen === 'ApprovalDetail' &&
          signedInRole !== null &&
          (canNavigateLegacyWorkScreens(signedInRole) ||
            signedInRole.trim().toLowerCase() === 'fco') &&
          dashboardApi &&
          params?.requestId
        ) {
          navigationRef.navigate('ApprovalDetail', { requestId: params.requestId });
        } else if (
          screen === 'EscalationDetail' &&
          signedInRole !== null &&
          ['fco', 'head', 'ah'].includes(signedInRole.trim().toLowerCase()) &&
          coordinationApi &&
          params?.escalationId
        ) {
          navigationRef.navigate('EscalationDetail', {
            escalationId: params.escalationId,
          });
        } else if (
          screen === 'Team' &&
          signedInRole !== null &&
          ['head', 'ah'].includes(signedInRole.trim().toLowerCase()) &&
          teamApi
        ) {
          navigationRef.navigate('Team');
        } else if (screen === 'Settings' && dashboardApi) {
          navigationRef.navigate('Settings');
        } else if (notificationsApi) {
          navigationRef.navigate('Notifications', {
            bannerMessage: params?.bannerMessage,
          });
        }
      });
    },
    [
      workspaceReady,
      signedInRole,
      navigationRef,
      tasksApi,
      notificationsApi,
      dashboardApi,
      teamApi,
      coordinationApi,
      festivalApi,
    ],
  );

  useEffect(() => {
    if (!push) {
      return undefined;
    }
    return push.onInboxIntent((intent) => {
      setInboxRevision((revision) => revision + 1);
      flushIntent(intent);
    });
  }, [push, flushIntent]);

  useEffect(() => {
    if (workspaceReady && pendingIntentRef.current) {
      const pending = pendingIntentRef.current;
      pendingIntentRef.current = null;
      flushIntent(pending);
    }
  }, [workspaceReady, flushIntent]);

  useEffect(() => {
    if (state.status !== 'signedIn' || !notificationsApi) {
      setUnreadCount(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const token = await controller.getToken();
        if (!token || cancelled) {
          return;
        }
        const res = await notificationsApi.list(token, true);
        if (!cancelled) {
          setUnreadCount(res.notifications.length);
        }
      } catch {
        if (!cancelled) setUnreadCount(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [state.status, signedInId, controller, notificationsApi, inboxRevision]);

  useEffect(() => {
    if (state.status !== 'signedIn' || !dashboardApi) {
      setApprovalCount(null);
      return;
    }
    const role = state.me.role.trim().toLowerCase();
    if (role !== 'ah' && role !== 'head' && role !== 'fco') {
      setApprovalCount(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const token = await controller.getToken();
        if (!token || cancelled) {
          return;
        }
        if (role === 'fco') {
          const queue = await dashboardApi.approvals(token);
          if (!cancelled) {
            setApprovalCount(
              queue.approvals.filter((item) => item.decision === null).length,
            );
          }
          return;
        }
        const response =
          role === 'head'
            ? await dashboardApi.head(token)
            : await dashboardApi.ah(token);
        if (!cancelled) {
          setApprovalCount(response.attention.approvals);
        }
      } catch {
        if (!cancelled) setApprovalCount(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [state, controller, dashboardApi, inboxRevision]);

  useEffect(() => {
    if (
      state.status !== 'signedIn' ||
      !coordinationApi ||
      state.me.role.trim().toLowerCase() !== 'fco'
    ) {
      setEscalationCount(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const token = await controller.getToken();
        if (!token || cancelled) {
          return;
        }
        const result = await coordinationApi.escalations(token);
        if (!cancelled) {
          setEscalationCount(
            result.escalations.filter((item) => item.status !== 'RESOLVED')
              .length,
          );
        }
      } catch {
        if (!cancelled) setEscalationCount(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [state, controller, coordinationApi, inboxRevision]);

  if (state.status === 'loading') {
    return <LoadingScreen />;
  }

  return (
    <NavigationContainer
      ref={navigationRef}
      linking={browser?.linking}
      theme={{ ...navigationTheme, colors: {
        primary: theme.colors.primary, background: theme.colors.surfaceMuted,
        card: theme.colors.surface, text: theme.colors.textPrimary,
        border: theme.colors.borderLight, notification: theme.colors.warningAccent,
      } }}
      onReady={() => {
        if (pendingIntentRef.current) {
          const pending = pendingIntentRef.current;
          pendingIntentRef.current = null;
          flushIntent(pending);
        }
      }}
    >
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {state.status === 'signedIn' &&
        !discordSkipped &&
        state.me.discord_linked === false ? (
          <Stack.Screen name="ConnectDiscordOnboarding">
            {() => (
              <ConnectDiscordScreen
                startDiscordLink={controller.startDiscordLink}
                onSkip={() => setDiscordSkippedFor(state.me.id)}
              />
            )}
          </Stack.Screen>
        ) : state.status === 'signedIn' &&
          state.me.role.trim().toLowerCase() === 'volunteer' &&
          !state.me.phone ? (
          <Stack.Screen name="PhoneOnboarding">
            {() => <PhoneOnboardingScreen savePhone={controller.saveMyPhone} />}
          </Stack.Screen>
        ) : state.status === 'signedIn' ? (
          <>
            <Stack.Screen name="Home" listeners={{
              focus: () => setInboxRevision((revision) => revision + 1),
            }}>
              {({ navigation }) => (
                <FestivalWorkspace
                  key={`${state.me.id}:${state.me.role}`}
                  me={state.me}
                  navigation={navigation}
                  controller={controller}
                  verticals={verticals}
                  notificationsApi={notificationsApi}
                  tasksApi={tasksApi}
                  dashboardApi={dashboardApi}
                  teamApi={teamApi}
                  festivalApi={festivalApi}
                  coordinationApi={coordinationApi}
                  unreadCount={unreadCount}
                  approvalCount={approvalCount}
                  escalationCount={escalationCount}
                  onUnreadCountChange={setUnreadCount}
                  onOpenIntent={flushIntent}
                  inboxRevision={inboxRevision}
                  onQueueChanged={() => setInboxRevision((revision) => revision + 1)}
                />
              )}
            </Stack.Screen>
            {notificationsApi ? (
              <Stack.Screen
                name="Notifications"
                options={{ headerShown: true, title: 'Notifications' }}
              >
                {({ route }) => (
                  <NotificationInboxScreen
                    api={notificationsApi}
                    getToken={controller.getToken}
                    onUnreadCountChange={setUnreadCount}
                    bannerMessage={route.params?.bannerMessage}
                    onOpenIntent={(intent) => flushIntent(intent)}
                  />
                )}
              </Stack.Screen>
            ) : null}
            {dashboardApi ? (
              <>
                {teamApi && ['fc', 'fco', 'head', 'ah'].includes(state.me.role.trim().toLowerCase()) ? (<>
                  <Stack.Screen name="Team" options={{ headerShown: true, title: 'Team' }}>
                    {({ route, navigation }) => (
                      <TeamScreen
                        api={teamApi}
                        getToken={controller.getToken}
                        role={state.me.role}
                        initialVerticalId={route.params?.verticalId ?? route.params?.verticalIds?.[0]}
                        onOpenPerson={(person, verticalId, verticalName) => navigation.push('TeamPerson', { person, verticalId, verticalName })}
                        onOpenLeaveRequests={signedInRole?.trim().toLowerCase() === 'ah' ? () => navigationRef.navigate('LeaveRequests') : undefined}
                        verticalIds={state.me.vertical_ids}
                        verticals={verticals}
                      />
                    )}
                  </Stack.Screen>
                  <Stack.Screen name="TeamPerson" options={{ headerShown: true, title: 'Team member' }}>
                    {({ route, navigation }) => <TeamPersonTasksScreen api={teamApi} getToken={controller.getToken}
                      person={route.params.person} verticalId={route.params.verticalId} verticalName={route.params.verticalName}
                      onOpenMember={(person) => navigation.push('TeamPerson', { ...route.params, person })} />}
                  </Stack.Screen>
                </>) : null}
                {teamApi && signedInRole?.trim().toLowerCase() === 'ah' ? (
                  <Stack.Screen name="LeaveRequests" options={{ headerShown: true, title: 'Leave requests' }}>
                    {() => <TeamScreen api={teamApi} getToken={controller.getToken} role={state.me.role}
                      verticalIds={state.me.vertical_ids} verticals={verticals} leaveOnly
                      onLeaveDecision={() => setInboxRevision((revision) => revision + 1)} />}
                  </Stack.Screen>
                ) : null}
                <Stack.Screen name="ConnectDiscord">
                  {({ navigation }) => (
                    <ConnectDiscordScreen
                      startDiscordLink={controller.startDiscordLink}
                      onSkip={() => navigation.goBack()}
                    />
                  )}
                </Stack.Screen>
                {tasksApi && signedInRole?.trim().toLowerCase() === 'fco' ? (
                  <Stack.Screen name="FcoCreateTask">
                    {({ navigation }) => (
                      <CreateFcoTaskScreen
                        tasksApi={tasksApi}
                        getToken={controller.getToken}
                        verticals={verticals}
                        onCreated={(taskId) => navigation.replace('WorkCreatedDetail', { taskId })}
                      />
                    )}
                  </Stack.Screen>
                ) : null}
                <Stack.Screen
                  name="Settings"
                  options={{ headerShown: true, title: 'Settings' }}
                >
                  {({ navigation }) => (
                    <SettingsScreen
                      me={state.me}
                      api={dashboardApi}
                      getToken={controller.getToken}
                      push={push}
                      browserNotifications={browser?.notificationSettings}
                      onSignOut={controller.signOut}
                      savePhone={controller.saveMyPhone}
                      onConnectDiscord={() => navigation.navigate('ConnectDiscord')}
                      onAppearance={() => navigation.navigate('Appearance')}
                      onDevelopersLog={festivalAppearance.developersLog.enabled ? () => navigation.navigate('DevelopersLog') : undefined}
                      onRequestLeave={
                        teamApi?.createLeaveRequest
                          ? async (verticalId) => {
                              const token = await controller.getToken();
                              if (!token) throw new Error('Not signed in');
                              await teamApi.createLeaveRequest!(token, verticalId);
                            }
                          : undefined
                      }
                    />
                  )}
                </Stack.Screen>
                <Stack.Screen name="Appearance" component={AppearanceScreen} options={{ headerShown: true, title: 'Appearance' }} />
                {festivalAppearance.developersLog.enabled && (
                  <Stack.Screen name="DevelopersLog" component={DevelopersLogScreen} options={{ headerShown: true, title: "Developer's Log" }} />
                )}
                {isAdmin ? (
                  <Stack.Screen
                    name="AdminDashboard"
                    options={{ headerShown: true, title: 'Admin dashboard' }}
                  >
                    {() => (
                      <AdminDashboardScreen
                        api={dashboardApi}
                        getToken={controller.getToken}
                      />
                    )}
                  </Stack.Screen>
                ) : null}
                {canNavigateLegacyWorkScreens(state.me.role) ||
                (state.me.role.trim().toLowerCase() === 'fco' &&
                  coordinationApi) ? (
                  <>
                    <Stack.Screen
                      name="Approvals"
                      options={{ headerShown: true, title: 'Approvals' }}
                    >
                      {({ navigation }) => (
                        <ApprovalsScreen
                          api={dashboardApi}
                          getToken={controller.getToken}
                          onSelectApproval={(requestId) =>
                            navigation.navigate('ApprovalDetail', { requestId })
                          }
                        />
                      )}
                    </Stack.Screen>
                    <Stack.Screen
                      name="ApprovalDetail"
                      options={{ headerShown: true, title: 'Approval' }}
                    >
                      {({ navigation, route }) => (
                        <ApprovalDetailScreen
                          requestId={route.params.requestId}
                          api={dashboardApi}
                          getToken={controller.getToken}
                          me={state.me}
                          coordinationApi={coordinationApi}
                          onOpenHeadsContacts={
                            state.me.role.trim().toLowerCase() === 'fco'
                              ? (verticalIds) =>
                                  navigation.navigate(teamApi ? 'Team' : 'FestivalHeads', { verticalIds })
                              : undefined
                          }
                          onDecisionSaved={(changed) => {
                            if (changed) {
                              setInboxRevision((revision) => revision + 1);
                            }
                          }}
                        />
                      )}
                    </Stack.Screen>
                  </>
                ) : null}
                {canNavigateLegacyWorkScreens(state.me.role) ? (
                  <>
                    {state.me.role.trim().toLowerCase() === 'head' ? (
                      <Stack.Screen
                        name="HeadOverview"
                        options={{ headerShown: true, title: 'Vertical overview' }}
                      >
                        {({ navigation }) => (
                          <HeadOverviewScreen
                            api={dashboardApi}
                            getToken={controller.getToken}
                            onSelectTask={(taskId) =>
                              navigation.navigate('CreatedTaskDetail', { taskId })
                            }
                          />
                        )}
                      </Stack.Screen>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}
            {festivalApi ? (
              <>
                {['fc', 'fco'].includes(
                  state.me.role.trim().toLowerCase(),
                ) ? (
                  <>
                    <Stack.Screen
                      name="FestivalOverview"
                      options={{
                        headerShown: true,
                        title: 'Festival overview',
                      }}
                    >
                      {() => (
                        <FestivalOverviewScreen
                          api={festivalApi}
                          getToken={controller.getToken}
                        />
                      )}
                    </Stack.Screen>
                    <Stack.Screen
                      name="FestivalHeads"
                      options={{
                        headerShown: true,
                        title: 'Heads directory',
                      }}
                    >
                      {({ navigation, route }) => (
                        <FestivalHeadsDirectoryScreen
                          api={festivalApi}
                          getToken={controller.getToken}
                          verticalIds={route.params?.verticalIds}
                          onSelectVerticalAhContacts={
                            state.me.role.trim().toLowerCase() === 'fco'
                              ? (verticalId) =>
                                  navigation.navigate('AhContacts', {
                                    verticalId,
                                  })
                              : undefined
                          }
                        />
                      )}
                    </Stack.Screen>
                  </>
                ) : null}
                {state.me.role.trim().toLowerCase() === 'fco' ? (
                  <Stack.Screen
                    name="AhContacts"
                    options={{ headerShown: true, title: 'AH contacts' }}
                  >
                    {({ route }) => (
                      <AhContactLookupScreen
                        api={festivalApi}
                        verticals={verticals}
                        getToken={controller.getToken}
                        initialVerticalId={route.params?.verticalId}
                      />
                    )}
                  </Stack.Screen>
                ) : null}
                <Stack.Screen
                  name="Announcements"
                  options={{ headerShown: true, title: 'Announcements' }}
                >
                  {({ navigation }) => (
                    <FestivalAnnouncementsScreen
                      api={festivalApi}
                      mode="feed"
                      verticals={verticals}
                      getToken={controller.getToken}
                      canManage={canManageAnnouncements}
                      onOpenCompose={
                        canManageAnnouncements
                          ? () => navigation.navigate('AnnouncementCompose')
                          : undefined
                      }
                      onOpenSent={
                        canManageAnnouncements
                          ? () => navigation.navigate('AnnouncementSent')
                          : undefined
                      }
                    />
                  )}
                </Stack.Screen>
                {['fc', 'fco'].includes(
                  state.me.role.trim().toLowerCase(),
                ) ? (
                  <>
                    <Stack.Screen
                      name="AnnouncementCompose"
                      options={{
                        headerShown: true,
                        title: 'Compose announcement',
                      }}
                    >
                      {() => (
                        <FestivalAnnouncementsScreen
                          api={festivalApi}
                          mode="compose"
                          verticals={verticals}
                          getToken={controller.getToken}
                          canManage
                          onPublished={() =>
                            setSentAnnouncementsVersion((version) => version + 1)
                          }
                        />
                      )}
                    </Stack.Screen>
                    <Stack.Screen
                      name="AnnouncementSent"
                      options={{
                        headerShown: true,
                        title: 'Sent announcements',
                      }}
                    >
                      {() => (
                        <FestivalAnnouncementsScreen
                          api={festivalApi}
                          mode="sent"
                          verticals={verticals}
                          getToken={controller.getToken}
                          canManage
                          refreshKey={sentAnnouncementsVersion}
                        />
                      )}
                    </Stack.Screen>
                  </>
                ) : null}
                {state.me.role.trim().toLowerCase() === 'fc' ? (
                  <>
                    <Stack.Screen
                      name="FestivalTasks"
                      options={{ headerShown: true, title: 'Festival tasks' }}
                    >
                      {({ navigation }) => (
                        <FestivalTaskListScreen
                          api={festivalApi}
                          mode="assignedByMe"
                          getToken={controller.getToken}
                          onCreate={() =>
                            navigation.navigate('FestivalTaskCreate')
                          }
                          onOpenTask={(taskId) =>
                            navigation.navigate('FestivalTaskDetail', {
                              taskId,
                              mode: 'assignedByMe',
                            })
                          }
                        />
                      )}
                    </Stack.Screen>
                    <Stack.Screen
                      name="FestivalTaskCreate"
                      options={{
                        headerShown: true,
                        title: 'Assign festival task',
                      }}
                    >
                      {({ navigation }) => (
                        <FestivalTaskCreateScreen
                          api={festivalApi}
                          tasksApi={tasksApi}
                          getToken={controller.getToken}
                          onCreated={(taskId) => taskId === undefined
                            ? navigation.goBack()
                            : navigation.replace('WorkCreatedDetail', { taskId })}
                        />
                      )}
                    </Stack.Screen>
                  </>
                ) : null}
                {['head', 'fco'].includes(
                  state.me.role.trim().toLowerCase(),
                ) ? (
                  <Stack.Screen
                    name="AssignedFestivalTasks"
                    options={{ headerShown: true, title: 'Tasks from FC' }}
                  >
                    {({ navigation }) => (
                      <FestivalTaskListScreen
                        api={festivalApi}
                        mode="assignedToMe"
                        getToken={controller.getToken}
                        onOpenTask={(taskId) =>
                          navigation.navigate('FestivalTaskDetail', {
                            taskId,
                            mode: 'assignedToMe',
                          })
                        }
                      />
                    )}
                  </Stack.Screen>
                ) : null}
                {['fc', 'fco', 'head'].includes(
                  state.me.role.trim().toLowerCase(),
                ) ? (
                  <Stack.Screen
                    name="FestivalTaskDetail"
                    options={{ headerShown: true, title: 'Festival task' }}
                  >
                    {({ navigation, route }) => (
                      <FestivalTaskDetailScreen
                        api={festivalApi}
                        mode={route.params.mode}
                        taskId={route.params.taskId}
                        showBack={false}
                        getToken={controller.getToken}
                        onBack={() => navigation.goBack()}
                      />
                    )}
                  </Stack.Screen>
                ) : null}
              </>
            ) : null}
            {dashboardApi && canNavigateLegacyWorkScreens(state.me.role) ? (
              <>
                <Stack.Screen
                  name="MyTasks"
                  options={{ headerShown: true, title: 'My tasks' }}
                >
                  {({ navigation }) => (
                    <VolunteerTasksScreen
                      mode="myTasks"
                      api={dashboardApi}
                      getToken={controller.getToken}
                      onSelectTask={(taskId) =>
                        navigation.navigate('TaskDetail', { taskId })
                      }
                    />
                  )}
                </Stack.Screen>
                <Stack.Screen
                  name="OpenTasks"
                  options={{ headerShown: true, title: 'Open tasks' }}
                >
                  {({ navigation }) => (
                    <VolunteerTasksScreen
                      mode="openTasks"
                      api={dashboardApi}
                      getToken={controller.getToken}
                      onSelectTask={(taskId) =>
                        navigation.navigate('TaskDetail', { taskId })
                      }
                    />
                  )}
                </Stack.Screen>
              </>
            ) : null}
            {tasksApi ? (
              <Stack.Screen
                name="TaskDetail"
                options={{ headerShown: true, title: 'Task' }}
              >
                {({ route, navigation }) => (
                  <TaskDetailScreen
                    taskId={route.params.taskId}
                    api={tasksApi}
                    getToken={controller.getToken}
                    me={state.me}
                    coordinationApi={coordinationApi}
                    scope={route.params.scope}
                    onDone={() => navigation.goBack()}
                  />
                )}
              </Stack.Screen>
            ) : null}
            {tasksApi && dashboardApi ? (
              <>
                <Stack.Screen name="WorkList" options={({ route }) => ({
                  headerShown: true,
                  title: { assigned: 'Incoming tasks', created: 'Created tasks', delegated: 'Delegated tasks' }[route.params.scope],
                })}>
                  {({ navigation, route }) => (
                    <WorkListScreen
                      api={tasksApi}
                      getToken={controller.getToken}
                      scope={route.params.scope}
                      onSelect={(taskId) => route.params.scope === 'created'
                        ? navigation.navigate('WorkCreatedDetail', { taskId })
                        : navigation.navigate('TaskDetail', { taskId, scope: route.params.scope })}
                    />
                  )}
                </Stack.Screen>
                <Stack.Screen name="WorkCreatedDetail" options={{ headerShown: true, title: 'Task' }}>
                  {({ navigation, route }) => (
                    <AhCreatedTaskDetailScreen
                      taskId={route.params.taskId}
                      dashboardApi={dashboardApi}
                      tasksApi={tasksApi}
                      getToken={controller.getToken}
                      me={state.me}
                      coordinationApi={coordinationApi}
                      createdScope
                      onCancelled={() => navigation.goBack()}
                    />
                  )}
                </Stack.Screen>
              </>
            ) : null}
            {dashboardApi &&
            tasksApi &&
            canNavigateLegacyWorkScreens(state.me.role) ? (
              <>
                <Stack.Screen
                  name="CreatedTasks"
                  options={{ headerShown: true, title: 'Created tasks' }}
                >
                  {({ navigation }) => (
                    <AhCreatedTasksScreen
                      api={dashboardApi}
                      getToken={controller.getToken}
                      onSelectTask={(taskId) =>
                        navigation.navigate('CreatedTaskDetail', { taskId })
                      }
                    />
                  )}
                </Stack.Screen>
                <Stack.Screen
                  name="CreateTask"
                  options={{ headerShown: true, title: 'Create task' }}
                >
                  {({ navigation }) => (
                    <CreateTaskScreen
                      me={state.me}
                      tasksApi={tasksApi}
                      dashboardApi={dashboardApi}
                      teamApi={teamApi}
                      getToken={controller.getToken}
                      onCreated={(taskId) =>
                        navigation.replace(tasksApi.createdProgress ? 'WorkCreatedDetail' : 'CreatedTaskDetail', { taskId })
                      }
                    />
                  )}
                </Stack.Screen>
                <Stack.Screen
                  name="CreatedTaskDetail"
                  options={{ headerShown: true, title: 'Created task' }}
                >
                  {({ route, navigation }) => (
                    <AhCreatedTaskDetailScreen
                      taskId={route.params.taskId}
                      me={state.me}
                      coordinationApi={coordinationApi}
                      dashboardApi={dashboardApi}
                      tasksApi={tasksApi}
                      getToken={controller.getToken}
                      onCancelled={() => navigation.goBack()}
                    />
                  )}
                </Stack.Screen>
              </>
            ) : null}
            {dashboardApi &&
            coordinationApi &&
            state.me.role.trim().toLowerCase() === 'fco' ? (
              <>
                <Stack.Screen
                  name="Coordination"
                  options={{ headerShown: true, title: 'Coordination' }}
                >
                  {({ navigation }) => (
                    <CoordinationScreen
                      api={coordinationApi}
                      getToken={controller.getToken}
                      onOpenTaskDetail={(taskId) =>
                        navigation.navigate('CoordinationTaskDetail', { taskId })
                      }
                    />
                  )}
                </Stack.Screen>
                <Stack.Screen
                  name="CoordinationTaskDetail"
                  options={{ headerShown: true, title: 'Cross-vertical task' }}
                >
                  {({ navigation, route }) => (
                    <CoordinationTaskDetailScreen
                      api={coordinationApi}
                      taskId={route.params.taskId}
                      getToken={controller.getToken}
                      onBack={() => navigation.goBack()}
                      onOpenEscalation={(escalationId) =>
                        navigation.navigate('EscalationDetail', {
                          escalationId,
                        })
                      }
                    />
                  )}
                </Stack.Screen>
                <Stack.Screen
                  name="Escalations"
                  options={{ headerShown: true, title: 'Escalations' }}
                >
                  {({ navigation }) => (
                    <EscalationInboxScreen
                      api={coordinationApi}
                      getToken={controller.getToken}
                      onOpenEscalation={(escalationId) =>
                        navigation.navigate('EscalationDetail', {
                          escalationId,
                        })
                      }
                    />
                  )}
                </Stack.Screen>
              </>
            ) : null}
            {coordinationApi &&
            ['fco', 'head', 'ah'].includes(
              state.me.role.trim().toLowerCase(),
            ) ? (
              <Stack.Screen
                name="EscalationDetail"
                options={{ headerShown: true, title: 'Escalation' }}
              >
                {({ navigation, route }) => (
                  <EscalationDetailScreen
                    api={coordinationApi}
                    escalationId={route.params.escalationId}
                    getToken={controller.getToken}
                    onBack={() => navigation.goBack()}
                    onOpenApproval={dashboardApi && signedInRole?.trim().toLowerCase() === 'fco'
                      ? (requestId) => navigation.navigate('ApprovalDetail', { requestId }) : undefined}
                    onOpenTaskDetail={
                      state.me.role.trim().toLowerCase() === 'fco'
                        ? (taskId) =>
                            navigation.navigate('CoordinationTaskDetail', {
                              taskId,
                            })
                        : undefined
                    }
                    onOpenHeadsContacts={
                      state.me.role.trim().toLowerCase() === 'fco' && festivalApi
                        ? (verticalIds) =>
                            navigation.navigate(teamApi && dashboardApi ? 'Team' : 'FestivalHeads', { verticalIds })
                        : undefined
                    }
                  />
                )}
              </Stack.Screen>
            ) : null}
          </>
        ) : state.status === 'consentRequired' ? (
          <Stack.Screen name="PrivacyConsent">
            {() => (
              <PrivacyConsentScreen
                notice={state.notice}
                onAccept={controller.acceptConsent}
                onSignOut={controller.signOut}
              />
            )}
          </Stack.Screen>
        ) : state.status === 'consentError' ? (
          <Stack.Screen name="PrivacyConsentError">
            {() => (
              <PrivacyConsentScreen
                error
                onRetry={controller.retryConsent}
                onSignOut={controller.signOut}
              />
            )}
          </Stack.Screen>
        ) : state.status === 'restoreError' ? (
          <Stack.Screen name="RestoreError">
            {() => (
              <RestoreErrorScreen
                onRetry={controller.restore}
                onSignOut={controller.signOut}
              />
            )}
          </Stack.Screen>
        ) : (
          <Stack.Screen name="SignIn">
            {() => __DEV__ && ANDROID_CONFIG.testing ? (
              <DebugIdentityScreen
                festivalName={ANDROID_CONFIG.festivalName}
                identities={ANDROID_CONFIG.identities}
                signIn={controller.switchDebugIdentity}
              />
            ) : (
              <SignInFlow
                signInWithGoogle={controller.signInWithGoogle}
                getGoogleIdToken={() => getGoogleIdToken()}
                startBrowserSignIn={browser?.startSignIn}
                browserSignInMessage={browser?.signInMessage}
              />
            )}
          </Stack.Screen>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
