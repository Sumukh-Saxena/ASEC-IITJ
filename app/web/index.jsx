import React, { useEffect, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiClient } from '../src/api/client';
import { HttpAuthApi } from '../src/auth/authApi';
import { SessionController } from '../src/auth/sessionController';
import { HttpConsentApi } from '../src/privacy/consentApi';
import { HttpCoordinationApi } from '../src/coordination/coordinationApi';
import { HttpDashboardApi } from '../src/dashboard/dashboardApi';
import { HttpFestivalApi } from '../src/festival/festivalApi';
import { RootNavigator } from '../src/navigation/RootNavigator';
import { HttpNotificationsApi } from '../src/notifications/notificationsApi';
import { HttpPushApi } from '../src/push/pushApi';
import { HttpTasksApi } from '../src/tasks/tasksApi';
import { HttpTeamApi } from '../src/teamApi';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { apiBase, linking } from './platform/links';
import { BrowserNotificationSettings, createWebPush, InstallGuidance } from './platform/push';
import { createBrowserSession, readSignInResult, revokeBrowserSession, signedOutKey, startBrowserSignIn } from './platform/session';
import './site.css';

const signInMessage = readSignInResult();
const store = createBrowserSession(apiBase);
const client = new ApiClient({
  baseUrl: apiBase,
  cookieSession: true,
  fetchImpl: window.fetch.bind(window),
  onUnauthorized: (binding) => { controller.handleUnauthorized(binding).catch(() => undefined); },
});
const authApi = new HttpAuthApi(client);
const push = createWebPush(new HttpPushApi(client), apiBase);
const controller = new SessionController({
  store, push, consent: new HttpConsentApi(client),
  api: {
    signInWithGoogle: (idToken) => authApi.signInWithGoogle(idToken),
    me: (token) => authApi.me(token),
    startDiscordLink: (token) => authApi.startDiscordLink(token),
    saveMyPhone: (token, phone) => authApi.saveMyPhone(token, phone),
    async logout(token) {
      store.markSignedOut(token);
      await revokeBrowserSession(apiBase);
    },
  },
});
const apis = {
  notificationsApi: new HttpNotificationsApi(client),
  tasksApi: new HttpTasksApi(client),
  dashboardApi: new HttpDashboardApi(client),
  teamApi: new HttpTeamApi(client),
  festivalApi: new HttpFestivalApi(client),
  coordinationApi: new HttpCoordinationApi(client),
};

function BrowserApp() {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const [offline, setOffline] = React.useState(!navigator.onLine);
  const [update, setUpdate] = React.useState(null);
  const [revision, setRevision] = React.useState(0);
  useEffect(() => {
    controller.restore().catch(() => undefined);
    revokeBrowserSession(apiBase).catch(() => undefined);
    const online = () => {
      setOffline(!navigator.onLine);
      if (navigator.onLine) {
        revokeBrowserSession(apiBase).catch(() => undefined);
        controller.validateCurrentSession().then(async () => {
          if (controller.getState().status !== 'signedIn') return;
          const token = await controller.getToken();
          if (token) await push.register(token);
        }).catch(() => undefined);
      }
    };
    const onForeground = () => {
      if (document.visibilityState === 'visible') online();
    };
    const onAccountChange = (event) => {
      if (event.key === signedOutKey) location.reload();
    };
    const onNotification = () => setRevision((value) => value + 1);
    window.addEventListener('online', online);
    window.addEventListener('offline', online);
    window.addEventListener('pageshow', onForeground);
    window.addEventListener('storage', onAccountChange);
    window.addEventListener('asec-notification', onNotification);
    document.addEventListener('visibilitychange', onForeground);
    const viewport = window.visualViewport;
    const resize = () => {
      const root = document.getElementById('root');
      if (viewport.scale === 1 && viewport.height < window.innerHeight - 100) {
        root.style.height = `${viewport.height}px`;
        const focused = document.activeElement;
        if (focused?.matches('input, textarea')) focused.scrollIntoView({ block: 'nearest' });
      } else {
        root.style.removeProperty('height');
      }
    };
    viewport?.addEventListener('resize', resize);
    const stopUpdates = registerWorker(setUpdate);
    return () => {
      stopUpdates();
      window.removeEventListener('online', online);
      window.removeEventListener('offline', online);
      window.removeEventListener('pageshow', onForeground);
      window.removeEventListener('storage', onAccountChange);
      window.removeEventListener('asec-notification', onNotification);
      document.removeEventListener('visibilitychange', onForeground);
      viewport?.removeEventListener('resize', resize);
    };
  }, []);
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        {offline && <div className="notice" role="status">Offline. Changes require a connection.</div>}
        {update && <div className="notice" role="status">
          ASEC update available. <button onClick={() => update.postMessage('activate')}>Reload to update</button>
        </div>}
        <RootNavigator controller={controller} state={state} {...apis} notificationRevision={revision}
          browser={{
            linking, signInMessage, startSignIn: () => startBrowserSignIn(apiBase),
            notificationSettings: <BrowserNotificationSettings push={push} controller={controller} />,
          }} />
        {state.status === 'signedOut' && <footer><InstallGuidance /></footer>}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function registerWorker(onUpdate) {
  if (!('serviceWorker' in navigator)) return () => {};
  let disposed = false;
  let registration;
  let installing;
  let hadController = Boolean(navigator.serviceWorker.controller);
  const activated = () => {
    if (hadController) location.reload();
    hadController = true;
  };
  const checkState = () => {
    if (!disposed && registration?.waiting && navigator.serviceWorker.controller) {
      onUpdate(registration.waiting);
    }
  };
  const checkUpdate = () => {
    installing?.removeEventListener('statechange', checkState);
    installing = registration.installing;
    installing?.addEventListener('statechange', checkState);
    checkState();
  };
  navigator.serviceWorker.addEventListener('controllerchange', activated);
  navigator.serviceWorker.register(`${apiBase}/app/sw.js`, { updateViaCache: 'none' })
    .then((worker) => {
      if (disposed) return;
      registration = worker;
      registration.addEventListener('updatefound', checkUpdate);
      if (registration.waiting) onUpdate(registration.waiting);
      checkUpdate();
      registration.update().catch(() => undefined);
    }).catch(() => undefined);
  return () => {
    disposed = true;
    registration?.removeEventListener('updatefound', checkUpdate);
    installing?.removeEventListener('statechange', checkState);
    navigator.serviceWorker.removeEventListener('controllerchange', activated);
  };
}

createRoot(document.getElementById('root')).render(<BrowserApp />);
