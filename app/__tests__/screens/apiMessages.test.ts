import { ApiError } from '../../src/api/errors';
import { messageForApiError } from '../../src/screens/messages';

it.each([
  ['unauthorized', 401, 'Your session expired. Please sign in again.'],
  ['forbidden', 403, 'You do not have permission to do that.'],
  ['not_found', 404, 'The app and the server disagree about this request.'],
  ['conflict', 409, 'The request conflicts with the current state. Try again.'],
  ['validation', 422, 'Could not load this screen. Try again.'],
  ['rate_limited', 429, 'Too many attempts. Wait a few minutes and try again.'],
  ['server', 503, 'The server could not complete the request. Try again.'],
  ['network', undefined, 'Could not reach the server. Check your connection and try again.'],
  ['timeout', undefined, 'Could not reach the server. Check your connection and try again.'],
] as const)('maps %s to the current operational message', (kind, status, message) => {
  expect(messageForApiError(new ApiError(kind, status, 'SYNTHETIC_PRIVATE_CODE'))).toBe(message);
});

it('uses the safe fallback instead of rendering an unexpected error', () => {
  expect(messageForApiError(new Error('private request context'), 'Try again.')).toBe('Try again.');
});
