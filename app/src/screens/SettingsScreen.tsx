import { useThemedStyles, fontFamily } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../theme/controls';
import appPackage from '../../package.json';
import { festivalAppearance } from '../theme/festivalAppearance';
import { Person, VerticalManagerEntry } from '../api/contract';
import { ApiError } from '../api/errors';
import { Button } from '../components/Button';
import { DashboardApi } from '../dashboard/dashboardApi';
import { PushController } from '../push/pushController';
import { usePushState } from '../push/usePushState';

import { messageForApiError, pushStatusLabel } from './messages';

export interface SettingsScreenProps {
  me: Person;
  api: DashboardApi;
  getToken: () => Promise<string | null>;
  push?: PushController;
  browserNotifications?: React.ReactNode;
  onSignOut: () => Promise<void> | void;
  onRequestLeave?: (verticalId: number) => Promise<void>;
  onConnectDiscord?: () => void;
  onAppearance?: () => void;
  onDevelopersLog?: () => void;
  savePhone?: (phone: string) => Promise<void>;
}

export function SettingsScreen({
  me,
  api,
  getToken,
  push,
  browserNotifications,
  onSignOut,
  onRequestLeave,
  savePhone,
  onConnectDiscord,
  onAppearance,
  onDevelopersLog,
}: SettingsScreenProps) {
  const styles = useThemedStyles(createStyles);
  const versionTaps = useRef(0);
  const onVersionTap = () => {
    if (!onDevelopersLog || !festivalAppearance.developersLog.enabled) return;
    versionTaps.current += 1;
    if (versionTaps.current === festivalAppearance.developersLog.versionTaps) {
      versionTaps.current = 0;
      onDevelopersLog();
    }
  };
  const [managers, setManagers] = useState<VerticalManagerEntry[]>([]);
  const [managerLoaded, setManagerLoaded] = useState(false);
  const [managerLoading, setManagerLoading] = useState(true);
  const [managerError, setManagerError] = useState<string | null>(null);
  const [leaveMessage, setLeaveMessage] = useState<string | null>(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [phoneInput, setPhoneInput] = useState(me.phone ?? '');
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneMessage, setPhoneMessage] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [systemSettingsError, setSystemSettingsError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const pushState = usePushState(push);

  const handleSavePhone = async () => {
    if (!savePhone) return;
    const trimmed = phoneInput.trim();
    if (!trimmed) {
      setPhoneError('Enter a valid phone number.');
      setPhoneMessage(null);
      return;
    }
    setPhoneBusy(true);
    setPhoneError(null);
    setPhoneMessage(null);
    try {
      await savePhone(trimmed);
      setPhoneMessage('Phone number updated.');
    } catch (caught) {
      setPhoneError(messageForApiError(caught));
    } finally {
      setPhoneBusy(false);
    }
  };

  const loadManager = useCallback(async () => {
    setManagerLoading(true);
    setManagerError(null);
    try {
      const token = await getToken();
      if (!token) {
        throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED');
      }
      const response = await api.manager(token);
      setManagers(response.managers);
      setManagerLoaded(true);
    } catch (error) {
      setManagerError(messageForApiError(error));
    } finally {
      setManagerLoading(false);
    }
  }, [api, getToken]);

  useEffect(() => {
    loadManager().catch(() => undefined);
  }, [loadManager]);

  const openSystemSettings = async () => {
    setSystemSettingsError(null);
    try {
      await Linking.openSettings();
    } catch {
      setSystemSettingsError('Could not open system settings.');
    }
  };

  const signOut = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  const verticals = me.vertical_ids.length === 0 ? 'None' : me.vertical_ids.join(', ');

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>Settings</Text>

      <Text style={styles.label}>Name</Text>
      <Text style={styles.value}>{me.name}</Text>
      <Text style={styles.label}>Role</Text>
      <Text style={styles.value}>{me.role}</Text>
      <Text style={styles.label}>Verticals</Text>
      <Text style={styles.value}>{verticals}</Text>

      <Text style={styles.label}>Phone</Text>
      <Text style={styles.value}>{me.phone ? me.phone : 'Not set'}</Text>
      {savePhone ? (
        <View style={styles.phoneSection}>
          <TextInput
            accessibilityLabel="Phone number"
            testID="settings-phone-input"
            keyboardType="phone-pad"
            placeholder="e.g. +919876543210"
            style={styles.input}
            value={phoneInput}
            onChangeText={setPhoneInput}
          />
          <Button
            label="Save phone"
            variant="secondary"
            loading={phoneBusy}
            testID="settings-phone-save"
            onPress={() => handleSavePhone().catch(() => undefined)}
            style={styles.secondaryButton}
          />
          {phoneMessage ? (
            <Text style={styles.meta}>{phoneMessage}</Text>
          ) : null}
          {phoneError ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {phoneError}
            </Text>
          ) : null}
        </View>
      ) : null}

      <Text style={styles.label}>Manager</Text>
      {managerLoading ? (
        <Text style={styles.meta}>Loading manager...</Text>
      ) : managerError ? (
        <View>
          <Text style={styles.error} accessibilityRole="alert">
            Could not load manager. {managerError}
          </Text>
          <Button
            label="Retry manager"
            variant="secondary"
            testID="settings-manager-retry"
            onPress={() => loadManager().catch(() => undefined)}
            style={styles.secondaryButton}
          />
        </View>
      ) : managerLoaded && managers.length > 0 ? (
        <View>
          {managers.map((entry) => (
            <View key={entry.vertical_id}>
              <Text style={styles.value}>
                {entry.vertical_name}: {entry.manager ? entry.manager.name : 'No manager listed'}
              </Text>
              {me.role.trim().toLowerCase() === 'volunteer' && onRequestLeave ? (
                <Button
                  label={`Request to leave ${entry.vertical_name}`}
                  variant="secondary"
                  loading={leaveBusy}
                  testID={`leave-request-${entry.vertical_id}`}
                  onPress={async () => {
                    setLeaveBusy(true);
                    setLeaveMessage(null);
                    try {
                      await onRequestLeave(entry.vertical_id);
                      setLeaveMessage(`Leave request sent for ${entry.vertical_name}.`);
                    } catch (err) {
                      setLeaveMessage(messageForApiError(err));
                    } finally {
                      setLeaveBusy(false);
                    }
                  }}
                  style={styles.secondaryButton}
                />
              ) : null}
            </View>
          ))}
          {leaveMessage ? <Text style={styles.meta}>{leaveMessage}</Text> : null}
        </View>
      ) : (
        <Text style={styles.value}>No manager listed</Text>
      )}

      <Text accessibilityRole="header" style={styles.label}>Discord</Text>
      <Text style={styles.value}>Discord linking is optional and can be skipped. You may miss Discord task updates if you skip it.</Text>
      {me.discord_linked === true ? <Text style={styles.value}>Connected</Text>
        : onConnectDiscord ? <Button label="Connect Discord" variant="secondary" onPress={onConnectDiscord} /> : null}
      {browserNotifications ?? <>
      <Text testID="settings-push-status" style={styles.meta}>
        {pushStatusLabel(pushState ?? 'unavailable')}
      </Text>
      <Button
        label="Open system settings"
        variant="secondary"
        testID="settings-system-settings"
        onPress={() => openSystemSettings().catch(() => undefined)}
        style={styles.secondaryButton}
      />
      {systemSettingsError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {systemSettingsError}
        </Text>
      ) : null}
      </>}

      {onAppearance && <Button label="Appearance" variant="secondary" onPress={onAppearance} />}
      {onDevelopersLog ? (
        <Button label={`Version ${appPackage.version}`} variant="secondary" onPress={onVersionTap} />
      ) : (
        <Text style={styles.meta}>Version {appPackage.version}</Text>
      )}

      <Button
        label="Sign out"
        variant="destructive"
        loading={signingOut}
        onPress={() => signOut().catch(() => undefined)}
        style={styles.signOutButton}
      />
    </ScrollView>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, typography, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: { padding: spacing["4xl"], gap: spacing.sm, backgroundColor: colors.surface, flexGrow: 1 },
  heading: { fontFamily: fontFamily(typography.display), color: colors.textPrimary, fontSize: fontSizes["5xl"], fontWeight: fontWeights.bold, marginBottom: spacing.lg },
  label: { color: colors.textSubtle, fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, marginTop: spacing.xl },
  value: { color: colors.textPrimary, fontSize: fontSizes.xl },
  meta: { color: colors.textMuted, fontSize: fontSizes.md, marginTop: spacing["4xl"] },
  error: { color: colors.destructive, fontSize: fontSizes.md, marginTop: spacing.sm },
  phoneSection: { marginTop: spacing.sm },
  input: {
    borderWidth: borders.standard,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    fontSize: fontSizes.base,
    color: colors.textPrimary,
  },
  secondaryButton: {
    alignSelf: 'flex-start',
    marginTop: spacing.md,
  },
  signOutButton: {
    marginTop: spacing['5xl'],
  },
});
