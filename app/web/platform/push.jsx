import React, { useEffect, useRef, useState } from 'react';
import { initializeApp } from '@firebase/app';
import { deleteToken, getMessaging, getToken, isSupported, onMessage } from '@firebase/messaging';
import { Button } from '../../src/components/Button';
import { Text } from '../../src/theme/controls';
import { useTheme } from '../../src/theme/ThemeProvider';
import { appRoot } from './links';

const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function isStandalone() {
  return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

export function InstallGuidance() {
  const theme = useTheme();
  return (
    <Text style={{ color: theme.colors.textSecondary }}>
      {isStandalone() ? 'ASEC is installed.' : appleMobile
        ? 'To install on iPhone, open ASEC in Safari, then choose Share → Add to Home Screen. Web Push requires the Home Screen app on iOS 16.4 or later.'
        : 'To install ASEC, use Install app or Add to Home Screen in your browser menu.'}
    </Text>
  );
}

export function createWebPush(api, base) {
  let messaging;
  let firebase;
  let owner;
  let endpoint;
  let unsubscribe;
  let pending = Promise.resolve();
  const prepare = async () => {
    if (appleMobile && !isStandalone()) return false;
    if (!('Notification' in window) || !(await isSupported())) return false;
    if (!messaging) {
      const result = await fetch(`${base}/app/runtime.json`, { cache: 'no-store' });
      firebase = (await result.json()).firebase;
      if (!firebase) return false;
      messaging = getMessaging(initializeApp(firebase));
      unsubscribe = onMessage(messaging, ({ data }) => {
        if (owner && data?.session_binding === owner) {
          window.dispatchEvent(new Event('asec-notification'));
        }
      });
    }
    return true;
  };
  const register = (token) => {
    owner = token;
    const operation = pending.catch(() => undefined).then(async () => {
      if (owner !== token || !('Notification' in window) || Notification.permission !== 'granted') return false;
      if (!(await prepare())) return false;
      const worker = await navigator.serviceWorker.getRegistration(appRoot);
      if (!worker?.active || Notification.permission !== 'granted') return false;
      const device = await getToken(messaging, {
        vapidKey: firebase.vapidKey, serviceWorkerRegistration: worker,
      });
      if (owner !== token) return false;
      const registered = await api.register(token, device);
      if (owner !== token) return false;
      endpoint = registered;
      return true;
    });
    pending = operation;
    return operation;
  };
  return {
    prepare,
    startAfterSignIn: register,
    startAfterRestore: register,
    register,
    async signOut(token) {
      owner = undefined;
      const id = endpoint;
      endpoint = undefined;
      unsubscribe?.();
      unsubscribe = undefined;
      const current = messaging;
      messaging = undefined;
      if (!id) return;
      // The session revocation makes this endpoint ineligible even if FCM or
      // the device cannot respond to best-effort subscription cleanup.
      api.deactivate(token, id).then(async () => {
        if (current && !owner) await deleteToken(current);
        if (!owner) {
          const worker = await navigator.serviceWorker.getRegistration(appRoot);
          const notifications = await worker?.getNotifications();
          notifications?.forEach((notification) => notification.close());
        }
      }).catch(() => undefined);
    },
  };
}

export function BrowserNotificationSettings({ push, controller }) {
  const theme = useTheme();
  const [status, setStatus] = useState('Checking notification support…');
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    push.prepare().then((supported) => {
      if (!mounted.current) return;
      setAvailable(supported);
      setStatus(supported ? `Browser permission: ${Notification.permission}`
        : 'Push is unavailable here. Notifications remain available in the Inbox.');
    }).catch(() => mounted.current && setStatus('Notification settings could not load.'));
    return () => { mounted.current = false; };
  }, [push]);
  return <>
    <InstallGuidance />
    <Text testID="settings-push-status" style={{ color: theme.colors.textSecondary }}>{status}</Text>
    {available && <Button label="Enable browser notifications" variant="secondary" loading={busy} onPress={async () => {
      setBusy(true);
      try {
        // Invoke immediately while Safari still has the click's user activation.
        const permission = await Notification.requestPermission();
        const token = await controller.getToken();
        const registered = permission === 'granted' && token && await push.register(token);
        setStatus(registered ? 'Browser push is enabled.' : `Browser permission: ${permission}`);
      } catch {
        setStatus('Push registration failed. Try again or use the Inbox.');
      } finally {
        setBusy(false);
      }
    }} />}
  </>;
}
