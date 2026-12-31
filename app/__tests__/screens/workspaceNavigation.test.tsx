import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => {
  const ReactLib = require('react');
  return {
    NavigationContainer: ({ children }: { children: React.ReactNode }) =>
      ReactLib.createElement(ReactLib.Fragment, null, children),
    useIsFocused: () => true,
    useNavigationContainerRef: () => ({
      isReady: () => true,
      navigate: jest.fn(),
    }),
  };
});

jest.mock('@react-navigation/native-stack', () => {
  const ReactLib: typeof import('react') = require('react');
  const collectScreens = (node: unknown): Array<Record<string, unknown>> => {
    if (!node) {
      return [];
    }
    if (Array.isArray(node)) {
      return node.flatMap(collectScreens);
    }
    if (!ReactLib.isValidElement(node)) {
      return [];
    }
    const element = node as { type?: unknown; props: Record<string, unknown> };
    if (element.type === ReactLib.Fragment) {
      return collectScreens(element.props.children);
    }
    return [element.props];
  };
  return {
    createNativeStackNavigator: () => {
      let changeScreen: ((next: { name: string; params?: unknown }) => void) | null =
        null;
      const navigation = {
        navigate: (name: string, params?: unknown) =>
          changeScreen?.({ name, params }),
        goBack: jest.fn(),
        replace: jest.fn(),
      };
      const Screen = () => null;
      const Navigator = ({ children }: { children: React.ReactNode }) => {
        const [active, setActive] = ReactLib.useState(
          { name: 'Home' } as { name: string; params?: unknown },
        );
        changeScreen = setActive;
        const screens = collectScreens(children);
        const current = screens.find(
          (candidate) => candidate.name === active.name,
        );
        if (!current) {
          return null;
        }
        const renderScreen = current.children;
        return typeof renderScreen === 'function'
          ? renderScreen({ navigation, route: { params: active.params ?? {} } })
          : null;
      };
      return { Navigator, Screen };
    },
  };
});
import { AdminDashboardResponse, ApprovalRequest, CoordinationTrackingResponse, EscalationListResponse } from '../../src/api/contract';
import { SessionController } from '../../src/auth/sessionController';
import { CoordinationApi } from '../../src/coordination/coordinationApi';
import { DashboardApi } from '../../src/dashboard/dashboardApi';
import { FestivalApi } from '../../src/festival/festivalApi';
import { RootNavigator } from '../../src/navigation/RootNavigator';
import { RestoreErrorScreen } from '../../src/screens/RestoreErrorScreen';

describe('Signed-in workspace navigation', () => {
  it.each([
    { role: 'Volunteer', verticalIds: [1, 3], verticals: '1, 3' },
    { role: 'AH', verticalIds: [2], verticals: '2' },
    { role: 'Head', verticalIds: [4], verticals: '4' },
    { role: 'Admin', verticalIds: [], verticals: 'None' },
  ])('opens Settings with the signed-in profile for $role', async ({
    role, verticalIds, verticals,
  }) => {
    const dashboardApi = {
      admin: jest.fn(),
      manager: jest.fn(async () => ({ managers: [] })),
      verticals: jest.fn(async () => ({ verticals: [] })),
    } as unknown as DashboardApi;
    const signOut = jest.fn(async () => undefined);
    const controller = {
      getToken: jest.fn(async () => 'session-token'),
      signOut,
    } as unknown as SessionController;

    await render(
      <RootNavigator
        controller={controller}
        dashboardApi={dashboardApi}
        state={{
          status: 'signedIn',
          me: {
            id: 7, name: 'Test person', role, vertical_ids: verticalIds, phone: '+910000000001',
          },
        }}
      />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByText('Test person')).toBeTruthy();
    expect(screen.getByText(role)).toBeTruthy();
    expect(screen.getByText(verticals)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(signOut).toHaveBeenCalledTimes(1);
  }, 90_000);

  it('keeps coordination and the pending count scoped to the FCO workspace', async () => {
    const controller = { getToken: async () => 'session-token' } as unknown as SessionController;
    const coordinationApi = {
      escalations: jest.fn(async () => ({ escalations: [] })),
    } as unknown as CoordinationApi;
    const dashboardApi = {
      verticals: jest.fn(async () => ({ verticals: [] })),
      approvals: jest.fn(async () => ({ approvals: [] })),
    } as unknown as DashboardApi;
    const me = { id: 21, name: 'Test person', role: 'FCO', vertical_ids: [] };
    const view = await render(<RootNavigator controller={controller} dashboardApi={dashboardApi}
      coordinationApi={coordinationApi} state={{ status: 'signedIn', me }} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Inbox' }));
    expect(await screen.findByRole('button', { name: 'Escalations (0)' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Overview' }));
    expect(screen.getByRole('button', { name: 'Cross-vertical coordination' })).toBeTruthy();
    await view.rerender(<RootNavigator controller={controller} dashboardApi={dashboardApi}
      coordinationApi={coordinationApi} state={{ status: 'signedIn', me: { ...me, role: 'FC' } }} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Overview' }));
    expect(screen.queryByRole('button', { name: 'Cross-vertical coordination' })).toBeNull();
    await fireEvent.press(screen.getByRole('tab', { name: 'Inbox' }));
    expect(screen.queryByRole('button', { name: /^Approvals/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Escalations/ })).toBeNull();
  }, 90_000);

  it('renders Admin dashboard for Admin only and loads it from the server', async () => {
    const adminPayload: AdminDashboardResponse = {
      messages: { total: 30, last_24h: 4, unknown_sender_last_24h: 2 },
      buckets: { PENDING: 3 },
      relevance: { relevant: 8, irrelevant: 2, failed: 1, unclassified: 1 },
      proposals: { pending_review: 2, accepted: 9, rejected: 1 },
      tasks: { total: 8, by_status: { NOT_STARTED: 3 }, by_vertical: [] },
      notifications: {
        pending: 1,
        delivered: 46,
        retrying: 2,
        exhausted: 0,
        no_endpoint: 1,
      },
      backlog: { unprocessed_buckets: 3, oldest_age_seconds: 120 },
      otp: { failed_last_24h: 1 },
      system: { processing_paused: false, delivery_paused: true },
    };
    const dashboardApi = {
      verticals: jest.fn(async () => ({ verticals: [] })),
      admin: jest.fn(async () => adminPayload),
    } as unknown as DashboardApi;
    const controller = {
      getToken: jest.fn(async () => 'session-token'),
      signOut: jest.fn(),
    } as unknown as SessionController;

    const admin = await render(
      <RootNavigator
        controller={controller}
        state={{
          status: 'signedIn',
          me: { id: 1, name: 'Admin One', role: 'Admin', vertical_ids: [] },
        }}
        dashboardApi={dashboardApi}
      />,
    );
    expect(screen.getByRole('tab', { name: 'System', selected: true })).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByText('Messages total: 30')).toBeTruthy(),
    );
    expect(dashboardApi.admin).toHaveBeenCalledWith('session-token');
    await admin.unmount();

    await render(
      <RootNavigator
        controller={controller}
        state={{
          status: 'signedIn',
          me: { id: 7, name: 'Vol One', role: 'Volunteer', vertical_ids: [1], phone: '+910000000001' },
        }}
        dashboardApi={dashboardApi}
      />,
    );
    expect(screen.queryByText('Admin dashboard')).toBeNull();
  });

  it('navigates an FCO to Approvals and shows the pending-count badge', async () => {
    const pending: ApprovalRequest = {
      request_id: 5,
      task_id: 22,
      requester_person_id: 4,
      requester_name: 'AH One',
      request_message: 'Need help',
      responsible_vertical_id: 2,
      responsible_vertical_name: 'Logistics',
      source_vertical_id: 1,
      source_vertical_name: 'Decor',
      task_description: 'Move chairs',
      task_type: 'CROSS_VERTICAL',
      assignment_mode: 'OPEN',
      people_needed: 2,
      people_needed_unlimited: false,
      created_at: '2026-12-14T10:00:00+00:00',
      decision: null,
      decision_message: null,
    };
    const dashboardApi = {
      verticals: jest.fn(async () => ({ verticals: [] })),
      approvals: jest
        .fn()
        .mockResolvedValueOnce({ approvals: [pending] })
        .mockResolvedValue({ approvals: [] }),
    } as unknown as DashboardApi;
    const coordinationApi = {
      escalations: jest.fn(async (): Promise<EscalationListResponse> => ({ escalations: [] })),
      tracking: jest.fn(async (): Promise<CoordinationTrackingResponse> => ({
        pending_requests: [],
        decided_requests: [],
        outstanding_tasks: [],
      })),
    } as unknown as CoordinationApi;
    const controller = {
      getToken: jest.fn(async () => 'session-token'),
      signOut: jest.fn(),
    } as unknown as SessionController;

    await render(
      <RootNavigator
        controller={controller}
        state={{
          status: 'signedIn',
          me: { id: 21, name: 'Coordinator One', role: 'FCO', vertical_ids: [] },
        }}
        dashboardApi={dashboardApi}
        coordinationApi={coordinationApi}
      />,
    );

    await fireEvent.press(screen.getByRole('tab', { name: 'Inbox' }));
    const approvalsButton = await screen.findByText('Approvals (1)');
    await fireEvent.press(approvalsButton);
    await waitFor(() =>
      expect(screen.getByText('No pending approvals.')).toBeTruthy(),
    );
  });

  it('opens Compose and Sent from Announcements for FC/FCO only', async () => {
    const festivalApi = {
      announcementFeed: jest.fn(async () => ({ announcements: [] })),
      sentAnnouncements: jest.fn(async () => ({ announcements: [] })),
    } as unknown as FestivalApi;
    const dashboardApi = {
      verticals: jest.fn(async () => ({ verticals: [] })),
    } as unknown as DashboardApi;
    const controller = {
      getToken: jest.fn(async () => 'session-token'),
      signOut: jest.fn(),
    } as unknown as SessionController;

    const fc = await render(
      <RootNavigator
        controller={controller}
        state={{
          status: 'signedIn',
          me: { id: 20, name: 'Festival Chief', role: 'FC', vertical_ids: [] },
        }}
        dashboardApi={dashboardApi}
        festivalApi={festivalApi}
      />,
    );
    await fireEvent.press(screen.getByRole('tab', { name: 'Inbox' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Announcements' }));
    await waitFor(() => expect(screen.getByText('No announcements yet.')).toBeTruthy());
    await fireEvent.press(screen.getByText('Compose announcement'));
    expect(screen.getByTestId('announcement-content')).toBeTruthy();
    await fc.unmount();

    const fco = await render(
      <RootNavigator
        controller={controller}
        state={{
          status: 'signedIn',
          me: { id: 21, name: 'Coordinator One', role: 'FCO', vertical_ids: [] },
        }}
        dashboardApi={dashboardApi}
        festivalApi={festivalApi}
      />,
    );
    await fireEvent.press(screen.getByRole('tab', { name: 'Inbox' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Announcements' }));
    await waitFor(() => expect(screen.getByText('No announcements yet.')).toBeTruthy());
    await fireEvent.press(screen.getByText('Sent announcements'));
    await waitFor(() => expect(festivalApi.sentAnnouncements).toHaveBeenCalledWith('session-token'));
    await fco.unmount();

    const head = await render(
      <RootNavigator
        controller={controller}
        state={{
          status: 'signedIn',
          me: { id: 8, name: 'Head Two', role: 'Head', vertical_ids: [1] },
        }}
        dashboardApi={dashboardApi}
        festivalApi={festivalApi}
      />,
    );
    await fireEvent.press(screen.getByRole('tab', { name: 'Inbox' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Announcements' }));
    await waitFor(() => expect(screen.getByText('No announcements yet.')).toBeTruthy());
    expect(screen.queryByText('Compose announcement')).toBeNull();
    expect(screen.queryByText('Sent announcements')).toBeNull();
    await head.unmount();
  });
});

describe('RestoreErrorScreen', () => {
  it('offers retry and local sign-out', async () => {
    const onRetry = jest.fn();
    const onSignOut = jest.fn();
    await render(<RestoreErrorScreen onRetry={onRetry} onSignOut={onSignOut} />);

    expect(
      screen.getByText(
        'Could not reach the server. Check your connection and try again.',
      ),
    ).toBeTruthy();

    await fireEvent.press(screen.getByText('Retry'));
    await fireEvent.press(screen.getByText('Sign out'));

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});
