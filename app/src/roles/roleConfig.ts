export type RoleKey = 'volunteer' | 'ah' | 'head' | 'admin' | 'fc' | 'fco';

export type WorkspaceTab = 'Tasks' | 'Team' | 'Overview' | 'Inbox' | 'System';

const WORKSPACE_TABS: Record<RoleKey, readonly WorkspaceTab[]> = {
  volunteer: ['Tasks', 'Inbox'],
  ah: ['Tasks', 'Team', 'Inbox'],
  head: ['Tasks', 'Team', 'Overview', 'Inbox'],
  fc: ['Tasks', 'Team', 'Overview', 'Inbox'],
  fco: ['Tasks', 'Team', 'Overview', 'Inbox'],
  admin: ['System', 'Inbox'],
};

export function getWorkspaceTabs(role: string): readonly WorkspaceTab[] {
  const key = normalizeRole(role);
  return key ? WORKSPACE_TABS[key] : ['Inbox'];
}

export function normalizeRole(role: string): RoleKey | null {
  const key = role.trim().toLowerCase();
  if (
    key === 'volunteer' ||
    key === 'ah' ||
    key === 'head' ||
    key === 'admin' ||
    key === 'fc' ||
    key === 'fco'
  ) {
    return key;
  }
  return null;
}

/** Older task routes apply to roster roles that used them before festival coordination. */
export function canNavigateLegacyWorkScreens(role: string): boolean {
  const roleKey = normalizeRole(role);
  return roleKey !== null && roleKey !== 'fc' && roleKey !== 'fco';
}
