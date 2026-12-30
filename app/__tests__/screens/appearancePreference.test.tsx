import React from 'react';
import { BackHandler } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { SessionController } from '../../src/auth/sessionController';
import type { DashboardApi } from '../../src/dashboard/dashboardApi';
import { Button } from '../../src/components/Button';
import { WorkspaceLayout } from '../../src/components/WorkspaceLayout';
import { FestivalWorkspace } from '../../src/navigation/FestivalWorkspace';
import { getWorkspaceTabs } from '../../src/roles/roleConfig';
import { SettingsScreen } from '../../src/screens/SettingsScreen';
import { Text } from '../../src/theme/controls';
import { ThemeProvider, useAppearance } from '../../src/theme/ThemeProvider';

jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));

function Controls() {
  const { theme, change, ready } = useAppearance();
  return (
    <>
      <Text>{theme.name}</Text>
      <Button label="Use Circuit" disabled={!ready} onPress={() => change('circuit')} />
      <Button label="Reset appearance" onPress={() => change(null)} />
    </>
  );
}

it('stores a local choice across mounts and restores the festival default on reset', async () => {
  let saved: string | null = null;
  const store = {
    read: async () => saved,
    write: async (id: string | null) => { saved = id; },
  };
  const app = <ThemeProvider store={store}><Controls /></ThemeProvider>;
  const first = await render(app);
  expect(screen.getByText('Isekai Shift')).toBeTruthy();
  await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Use Circuit' })); });
  expect(screen.getByText('Circuit')).toBeTruthy();
  await first.unmount();
  await render(app);
  await waitFor(() => expect(screen.getByText('Circuit')).toBeTruthy());
  await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Reset appearance' })); });
  expect(screen.getByText('Isekai Shift')).toBeTruthy();
  expect(saved).toBeNull();
});

it.each(['asec-classic', 'isekai-shift', 'circuit'])('keeps role navigation and Settings available under %s', async (id) => {
  const controller = { getToken: async () => null } as unknown as SessionController;
  const navigate = jest.fn();
  const navigation = { navigate } as unknown as React.ComponentProps<typeof FestivalWorkspace>['navigation'];
  const store = { read: async () => null, write: async () => undefined };
  for (const role of ['Volunteer', 'AH', 'Head', 'FC', 'FCO', 'Admin']) {
    const tabs = getWorkspaceTabs(role);
    const view = await render(
      <ThemeProvider defaultId={id} store={store}>
        <FestivalWorkspace me={{ id: 1, role, name: 'Test person', vertical_ids: [] }}
          controller={controller} verticals={[]} navigation={navigation}
          unreadCount={null} approvalCount={null} escalationCount={null}
          inboxRevision={0} onUnreadCountChange={jest.fn()} onOpenIntent={jest.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByRole('tab', { name: tabs[0], selected: true })).toBeTruthy();
    for (const tab of tabs) expect(screen.getByRole('tab', { name: tab })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: role === 'Admin' ? 'Tasks' : 'System' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
    expect(navigate).toHaveBeenLastCalledWith('Settings');
    await view.unmount();
  }
});

it('opens the configured Developer’s Log on the seventh version tap', async () => {
  const open = jest.fn();
  await render(<SettingsScreen me={{ id: 1, role: 'Admin', name: 'Test person', vertical_ids: [] }}
    api={{} as DashboardApi} getToken={async () => null} onSignOut={jest.fn()} onDevelopersLog={open} />);
  const version = screen.getByRole('button', { name: /^Version / });
  for (let tap = 0; tap < 6; tap += 1) await fireEvent.press(version);
  expect(open).not.toHaveBeenCalled();
  await fireEvent.press(version);
  expect(open).toHaveBeenCalledTimes(1);
});

it('returns to the default tab on Android Back and retains the visited tab state', async () => {
  const subscriptions: Array<() => boolean | null | undefined> = [];
  const back = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, callback) => {
    subscriptions.push(() => callback({ type: 'hardwareBackPress', timeStamp: 0 }));
    return { remove: jest.fn() };
  });
  const tabs = ['Tasks', 'Inbox'] as const;
  function Counters() {
    const [visits, setVisits] = React.useState(0);
    return <Button label={`Updates opened ${visits}`} onPress={() => setVisits((count) => count + 1)} />;
  }
  function Workspace() {
    const [tab, setTab] = React.useState<(typeof tabs)[number]>('Tasks');
    return <WorkspaceLayout items={tabs} selected={tab} onSelect={setTab} onSettings={jest.fn()}
      focused render={(item) => item === 'Inbox' ? <Counters /> : <Text>Assigned tasks</Text>} />;
  }
  try {
    await render(<Workspace />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Inbox' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Updates opened 0' }));
    await act(() => { expect(subscriptions.at(-1)?.()).toBe(true); });
    expect(screen.getByRole('tab', { name: 'Tasks', selected: true })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Updates opened 1' })).toBeNull();
    await fireEvent.press(screen.getByRole('tab', { name: 'Inbox' }));
    expect(screen.getByRole('button', { name: 'Updates opened 1' })).toBeTruthy();
  } finally {
    back.mockRestore();
  }
});
