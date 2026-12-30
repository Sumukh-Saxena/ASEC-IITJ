import { getPathFromState, getStateFromPath } from '@react-navigation/native';

const manifest = document.querySelector('link[rel="manifest"]');
export const appRoot = new URL('.', manifest.href).pathname;
export const apiBase = location.origin + appRoot.slice(0, -'/app/'.length);
const number = (value) => /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))
  ? Number(value) : 0;

const config = {
  path: appRoot.slice(1, -1),
  initialRouteName: 'Home',
  screens: {
    Home: '',
    Settings: 'settings',
    Appearance: 'appearance',
    DevelopersLog: 'developers-log',
    Notifications: 'inbox',
    TaskDetail: { path: 'tasks/:taskId', parse: { taskId: number } },
    WorkCreatedDetail: { path: 'created/:taskId', parse: { taskId: number } },
    ApprovalDetail: { path: 'approvals/:requestId', parse: { requestId: number } },
    EscalationDetail: { path: 'coordination/escalations/:escalationId', parse: { escalationId: number } },
    FestivalTaskDetail: {
      path: 'festival-tasks/:mode/:taskId',
      parse: { taskId: number, mode: (value) => value === 'assigned-by-me' ? 'assignedByMe' : 'assignedToMe' },
      stringify: { mode: (value) => value === 'assignedByMe' ? 'assigned-by-me' : 'assigned-to-me' },
    },
    Team: 'team',
  },
};

export const linking = {
  prefixes: [location.origin],
  config,
  getPathFromState(state) {
    // React Navigation serializes surplus params as a query. Team cards and
    // notifications may contain private data, so expose only registered paths.
    return getPathFromState(state, config).split('?', 1)[0];
  },
  getStateFromPath(path) {
    return getStateFromPath(path.split('?', 1)[0], config);
  },
};
