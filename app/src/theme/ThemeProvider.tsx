import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StatusBar } from 'react-native';
import * as Keychain from 'react-native-keychain';
import { festivalAppearance } from './festivalAppearance';
import { resolveTheme, ThemeSchema, themeRegistry } from './tokens';

const SERVICE = 'com.asec.app.appearance';

export interface ThemePreferenceStore {
  read: () => Promise<string | null>;
  write: (value: string | null) => Promise<void>;
}

const deviceStore: ThemePreferenceStore = {
  async read() {
    const value = await Keychain.getGenericPassword({ service: SERVICE });
    return value ? value.password : null;
  },
  async write(value) {
    if (value === null) {
      const cleared = await Keychain.resetGenericPassword({ service: SERVICE });
      if (!cleared) throw new Error('Appearance preference could not be cleared');
      return;
    }
    const saved = await Keychain.setGenericPassword('theme', value, { service: SERVICE });
    if (!saved) throw new Error('Appearance preference could not be saved');
  },
};

interface Appearance {
  theme: ThemeSchema;
  preference: string | null;
  change: (themeId: string | null) => Promise<void>;
  ready: boolean;
}

const AppearanceContext = createContext<Appearance>({
  theme: resolveTheme('asec-classic'), preference: null, change: async () => undefined, ready: true,
});

export function ThemeProvider({ children, store = deviceStore, defaultId = festivalAppearance.defaultTheme }: {
  children: ReactNode;
  store?: ThemePreferenceStore;
  defaultId?: string;
}) {
  const [preference, setPreference] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const pending = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    let mounted = true;
    store.read().then((value) => {
      if (mounted) setPreference(value);
    }).catch(() => undefined).finally(() => {
      if (mounted) setReady(true);
    });
    return () => { mounted = false; };
  }, [store]);
  const change = useCallback((id: string | null) => {
    if (id !== null && !Object.prototype.hasOwnProperty.call(themeRegistry, id)) {
      return Promise.reject(new Error('Theme unavailable'));
    }
    const operation = pending.current.then(async () => {
      await store.write(id);
      setPreference(id);
    });
    pending.current = operation.catch(() => undefined);
    return operation;
  }, [store]);
  const theme = resolveTheme(preference ?? defaultId);
  const value = useMemo(() => ({ theme, preference, change, ready }), [theme, preference, change, ready]);
  return (
    <AppearanceContext.Provider value={value}>
      <StatusBar barStyle={theme.appearance === 'dark' ? 'light-content' : 'dark-content'} />
      {children}
    </AppearanceContext.Provider>
  );
}

export const useAppearance = () => useContext(AppearanceContext);
export const useTheme = () => useAppearance().theme;

export function useThemedStyles<Styles>(create: (theme: ThemeSchema) => Styles): Styles {
  const theme = useTheme();
  return useMemo(() => create(theme), [create, theme]);
}

export function fontFamily(font: ThemeSchema['typography']['display']): string | undefined {
  return font === 'system' ? undefined : font;
}
