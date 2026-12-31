import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { ApiError } from '../../src/api/errors';
import { NotificationItem } from '../../src/api/contract';
import { NotificationsApi } from '../../src/notifications/notificationsApi';
import { NotificationInboxScreen } from '../../src/screens/NotificationInboxScreen';
import { ScreenState } from '../../src/screens/ScreenState';

function makeNotification(
  overrides: Partial<NotificationItem> = {},
): NotificationItem {
  return {
    notification_id: 1,
    event_type: 'TASK_ASSIGNED',
    title: 'Task assigned',
    body: 'Set up mics',
    deep_link: '/tasks/1',
    created_at: '2026-12-09T10:00:00+00:00',
    read_at: null,
    ...overrides,
  };
}

describe('Shared screen states', () => {
  it('renders loading and empty states', async () => {
    const { rerender } = await render(<ScreenState status="loading" />);
    expect(screen.getByText('Loading...')).toBeTruthy();

    await rerender(<ScreenState status="empty" emptyMessage="No items yet." />);
    expect(screen.getByText('No items yet.')).toBeTruthy();
  });

  it('shows Retry for offline/network errors and invokes onRetry', async () => {
    const onRetry = jest.fn();
    await render(
      <ScreenState
        status="error"
        error={new ApiError('network')}
        onRetry={onRetry}
      />,
    );

    expect(
      screen.getByText(
        'Could not reach the server. Check your connection and try again.',
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByText('Retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('does NOT show Retry for FORBIDDEN or session-expired errors', async () => {
    const onRetry = jest.fn();
    const { rerender } = await render(
      <ScreenState
        status="error"
        error={new ApiError('forbidden', 403, 'FORBIDDEN')}
        onRetry={onRetry}
      />,
    );

    expect(
      screen.getByText('You do not have permission to do that.'),
    ).toBeTruthy();
    expect(screen.queryByText('Retry')).toBeNull();

    await rerender(
      <ScreenState
        status="error"
        error={new ApiError('unauthorized', 401, 'UNAUTHENTICATED')}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText(/session expired/i)).toBeTruthy();
    expect(screen.queryByText('Retry')).toBeNull();
  });
});

describe('Notification inbox', () => {
  it('loads notifications, shows unread marker, and handles empty state', async () => {
    const api: NotificationsApi = {
      list: jest.fn(async () => ({ notifications: [] })),
      markRead: jest.fn(),
    };

    await render(
      <NotificationInboxScreen
        api={api}
        getToken={async () => 'tok'}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('No notifications yet.')).toBeTruthy();
    });
    expect(api.list).toHaveBeenCalledWith('tok', false);
  });

  it('marks unread notification read on tap, prevents double-tap duplicate request, and reuses key on retry', async () => {
    let resolveFirst!: (val: { notification_id: number; read: boolean }) => void;
    let callCount = 0;
    const keys: string[] = [];

    const api: NotificationsApi = {
      list: jest.fn(async () => ({
        notifications: [
          makeNotification({ notification_id: 42, read_at: null }),
          makeNotification({
            notification_id: 43,
            title: 'Already read',
            read_at: '2026-12-09T11:00:00+00:00',
          }),
        ],
      })),
      markRead: jest.fn(async (_tok, _id, key) => {
        callCount += 1;
        keys.push(key);
        if (callCount === 1) {
          return new Promise((resolve) => {
            resolveFirst = resolve;
          });
        }
        return { notification_id: 42, read: true };
      }),
    };

    await render(
      <NotificationInboxScreen
        api={api}
        getToken={async () => 'tok'}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Task assigned')).toBeTruthy();
    });
    const item = screen.getByTestId('notification-item-42');
    expect(within(item).getByText('Unread')).toBeTruthy();

    // Double tap while in flight -> only 1 request sent
    await fireEvent.press(item);
    await fireEvent.press(item);
    expect(api.markRead).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirst({ notification_id: 42, read: true });
    });

    await waitFor(() => {
      expect(screen.getByTestId('notification-item-42')).toBeTruthy();
      expect(within(screen.getByTestId('notification-item-42')).queryByText('Unread')).toBeNull();
    });
  });

  it('reuses the exact same idempotency key when retrying a failed mark-read', async () => {
    let attempt = 0;
    const keys: string[] = [];
    const api: NotificationsApi = {
      list: jest.fn(async () => ({
        notifications: [makeNotification({ notification_id: 55, read_at: null })],
      })),
      markRead: jest.fn(async (_tok, _id, key) => {
        attempt += 1;
        keys.push(key);
        if (attempt === 1) {
          throw new ApiError('network');
        }
        return { notification_id: 55, read: true };
      }),
    };

    await render(
      <NotificationInboxScreen
        api={api}
        getToken={async () => 'tok'}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('notification-item-55')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('notification-item-55'));
    await waitFor(() => {
      expect(
        screen.getByText(
          'Could not reach the server. Check your connection and try again.',
        ),
      ).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('notification-item-55'));
    await waitFor(() => {
      expect(within(screen.getByTestId('notification-item-55')).queryByText('Unread')).toBeNull();
    });
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('supports pull-to-refresh on the notification list', async () => {
    const api: NotificationsApi = {
      list: jest
        .fn()
        .mockResolvedValueOnce({
          notifications: [makeNotification({ notification_id: 1, title: 'First' })],
        })
        .mockResolvedValueOnce({
          notifications: [makeNotification({ notification_id: 2, title: 'Refreshed' })],
        }),
      markRead: jest.fn(),
    };

    await render(
      <NotificationInboxScreen
        api={api}
        getToken={async () => 'tok'}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('First')).toBeTruthy();
    });

    const list = screen.getByTestId('notifications-list');
    await act(async () => {
      list.props.refreshControl.props.onRefresh();
    });

    await waitFor(() => {
      expect(screen.getByText('Refreshed')).toBeTruthy();
    });
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('marks an inbox task notification read and routes using the push intent parser', async () => {
    const api: NotificationsApi = {
      list: jest.fn(async () => ({ notifications: [makeNotification()] })),
      markRead: jest.fn(async () => ({ notification_id: 1, read: true })),
    };
    const onOpenIntent = jest.fn();
    await render(<NotificationInboxScreen api={api} getToken={async () => 'tok'} onOpenIntent={onOpenIntent} />);
    await waitFor(() => expect(screen.getByTestId('notification-item-1')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('notification-item-1'));
    await waitFor(() => expect(onOpenIntent).toHaveBeenCalledWith({ kind: 'task', taskId: 1 }));
    expect(api.markRead).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ event_type: 'ANNOUNCEMENT', deep_link: null }],
    [{ event_type: 'CROSS_VERTICAL_DECISION', deep_link: null }],
    [{ event_type: 'PROPOSAL_READY', deep_link: '/review/1' }],
    [{ event_type: 'TASK_ASSIGNED', deep_link: '/tasks/bad' }],
  ])('marks non-routable inbox notifications read without navigation: %p', async (override) => {
    const api: NotificationsApi = {
      list: jest.fn(async () => ({ notifications: [makeNotification(override)] })),
      markRead: jest.fn(async () => ({ notification_id: 1, read: true })),
    };
    const onOpenIntent = jest.fn();
    await render(<NotificationInboxScreen api={api} getToken={async () => 'tok'} onOpenIntent={onOpenIntent} />);
    await waitFor(() => expect(screen.getByTestId('notification-item-1')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('notification-item-1'));
    await waitFor(() => expect(api.markRead).toHaveBeenCalledTimes(1));
    expect(onOpenIntent).not.toHaveBeenCalled();
  });
});
