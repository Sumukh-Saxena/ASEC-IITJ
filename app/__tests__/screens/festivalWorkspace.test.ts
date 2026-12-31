import { canNavigateLegacyWorkScreens, getWorkspaceTabs, normalizeRole } from '../../src/roles/roleConfig';

describe('festival workspace navigation (FR-UI-02–05, FR-UI-09, FR-UI-12)', () => {
  it.each([
    ['Volunteer', ['Tasks', 'Inbox']],
    ['AH', ['Tasks', 'Team', 'Inbox']],
    ['Head', ['Tasks', 'Team', 'Overview', 'Inbox']],
    ['FC', ['Tasks', 'Team', 'Overview', 'Inbox']],
    ['FCO', ['Tasks', 'Team', 'Overview', 'Inbox']],
    ['Admin', ['System', 'Inbox']],
    ['unknown', ['Inbox']],
  ])('exposes the workspace destinations for %s in default order', (role, tabs) => {
    expect(getWorkspaceTabs(role as string)).toEqual(tabs);
  });

  it('normalizes roster role labels and rejects unknown roles for legacy routes', () => {
    expect(normalizeRole(' FcO ')).toBe('fco');
    expect(normalizeRole('unknown')).toBeNull();
    for (const role of ['Volunteer', 'AH', 'Head', 'Admin']) {
      expect(canNavigateLegacyWorkScreens(role)).toBe(true);
    }
    for (const role of ['FC', 'FCO', 'unknown']) {
      expect(canNavigateLegacyWorkScreens(role)).toBe(false);
    }
  });
});
