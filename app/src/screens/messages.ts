import { ApiError, ApiErrorKind } from '../api/errors';

export const NETWORK_MESSAGE =
  'Could not reach the server. Check your connection and try again.';

export const RATE_LIMIT_MESSAGE =
  'Too many attempts. Wait a few minutes and try again.';

export const SIGN_IN_FAILED_MESSAGE = 'Could not sign in. Try again.';

export const SERVER_MESSAGE =
  'The server could not complete the request. Try again.';

export const FORBIDDEN_MESSAGE = 'You do not have permission to do that.';

export const NOT_FOUND_MESSAGE =
  'The app and the server disagree about this request.';

export const CONFLICT_MESSAGE =
  'The request conflicts with the current state. Try again.';

export const SESSION_EXPIRED_MESSAGE =
  'Your session expired. Please sign in again.';

export const LOADING_MESSAGE = 'Loading...';

export const NO_NOTIFICATIONS_MESSAGE = 'No notifications yet.';

export const FIRST_50_LIMIT_MESSAGE =
  'Showing the first 50. More are not shown in this version.';

export const NO_MY_TASKS_MESSAGE = 'No tasks assigned to you yet.';

export const NO_OPEN_TASKS_MESSAGE = 'No open tasks available right now.';

export const CONFLICT_REFRESHED_MESSAGE =
  'This task changed on the server. Showing the latest state.';

export const STALE_EDIT_MESSAGE =
  'This task changed. Your changes were not saved.';

export const ESCALATION_CONFLICT_MESSAGE =
  'This item changed on the server. Showing the latest state.';

export const ESCALATION_REASON_TOO_LONG =
  'Reason must be 1000 characters or fewer.';

export const ESCALATION_TITLE_REQUIRED = 'Enter an escalation title.';

export const ESCALATION_TITLE_TOO_LONG = 'Title must be 120 characters or fewer.';

export const ESCALATION_DESCRIPTION_TOO_LONG =
  'Description must be 1000 characters or fewer.';

export const DECLINE_REASON_REQUIRED = 'Enter a decline reason.';

export const DECLINE_CONFLICT_MESSAGE =
  'This task changed on the server. Showing the latest state.';

export const DECLINE_HELP_TEXT =
  'Declining cancels this task and notifies its creator.';

export const DISCARD_EDIT_CONFIRM = 'Discard your changes?';

export const REASSIGN_CHOOSE_REMOVE = 'Choose the person to replace.';

export const REASSIGN_CHOOSE_ADD = 'Choose a replacement volunteer.';

export const EMPTY_TASK_DESCRIPTION_MESSAGE = 'Enter a task description.';

export const INVALID_PEOPLE_MESSAGE = 'Enter a whole number of people.';

export const GENERIC_LOAD_ERROR_MESSAGE =
  'Could not load this screen. Try again.';

export function isRetryableApiError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.kind !== 'forbidden' && error.kind !== 'unauthorized';
  }
  return true;
}

export function messageForApiError(
  error: unknown,
  fallback = GENERIC_LOAD_ERROR_MESSAGE,
): string {
  if (error instanceof ApiError) {
    if (error.kind === 'unauthorized') {
      return SESSION_EXPIRED_MESSAGE;
    }
    const shared = SHARED[error.kind];
    if (shared) {
      return shared;
    }
  }
  return fallback;
}

/** Human-readable push registration status for Settings. */
export function pushStatusLabel(
  state: 'unavailable' | 'idle' | 'asking' | 'denied' | 'registering' | 'registered' | 'error',
): string {
  switch (state) {
    case 'registered':
      return 'Notifications: on';
    case 'unavailable':
      return 'Notifications: unavailable';
    case 'registering':
      return 'Notifications: turning on';
    case 'asking':
    case 'idle':
    case 'denied':
    case 'error':
      return 'Notifications: off';
  }
}

/** Safe user-facing text for common API failures. */
const SHARED: Partial<Record<ApiErrorKind, string>> = {
  network: NETWORK_MESSAGE,
  timeout: NETWORK_MESSAGE,
  forbidden: FORBIDDEN_MESSAGE,
  not_found: NOT_FOUND_MESSAGE,
  conflict: CONFLICT_MESSAGE,
  rate_limited: RATE_LIMIT_MESSAGE,
  server: SERVER_MESSAGE,
};
