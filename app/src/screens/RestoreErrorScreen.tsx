import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../theme/controls';
import { Button } from '../components/Button';

import { NETWORK_MESSAGE } from './messages';

export interface RestoreErrorScreenProps {
  onRetry: () => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
}

/**
 * App-start retry state. The app deliberately does not store a role or
 * verticals it wrote itself, so a network failure on GET /me shows this screen
 * instead of an offline home with stale authority data.
 */
export function RestoreErrorScreen({
  onRetry,
  onSignOut,
}: RestoreErrorScreenProps) {
  const styles = useThemedStyles(createStyles);
  const [busy, setBusy] = useState(false);

  const retry = async () => {
    setBusy(true);
    try {
      await onRetry();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Could not load your profile</Text>
      <Text style={styles.body}>{NETWORK_MESSAGE}</Text>

      <Button label="Retry" loading={busy} onPress={retry} />

      <Button
        label="Sign out"
        variant="secondary"
        disabled={busy}
        onPress={onSignOut}
        style={styles.signOutButton}
      />
    </View>
  );
}

const createStyles = ({ colors, spacing, fontSizes, fontWeights }: ThemeSchema) => StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing["5xl"],
    backgroundColor: colors.surface,
  },
  title: {
    fontSize: fontSizes["5xl"],
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
    marginBottom: spacing.xl,
  },
  body: {
    fontSize: fontSizes.lg,
    color: colors.textSecondary,
    marginBottom: spacing["5xl"],
  },
  signOutButton: {
    marginTop: spacing.md,
  },
});
