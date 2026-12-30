import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Text } from '../theme/controls';
import { Button } from '../components/Button';
import { messageForApiError } from './messages';

export interface ConnectDiscordScreenProps {
  startDiscordLink: () => Promise<{ authorize_url: string }>;
  onSkip: () => void;
}

/**
 * Optional Connect Discord onboarding step (OD-F-5, FR-UI-10).
 * Always skippable with a permanent warning that the user may miss task updates.
 * No self-service disconnect or overwrite is offered.
 */
export function ConnectDiscordScreen({
  startDiscordLink,
  onSkip,
}: ConnectDiscordScreenProps) {
  const styles = useThemedStyles(createStyles);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConnect = async () => {
    setBusy(true);
    setError(null);
    try {
      const { authorize_url } = await startDiscordLink();
      await Linking.openURL(authorize_url);
    } catch (caught) {
      setError(messageForApiError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Connect Discord (Optional)</Text>
      <Text style={styles.warning} accessibilityRole="alert">
        If you skip connecting Discord, you may miss task updates. Linking is
        optional and you can continue without it.
      </Text>

      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <Button
        label="Connect Discord"
        loading={busy}
        onPress={handleConnect}
      />
      <View style={styles.skip}>
        <Button
          label="Skip for now"
          variant="secondary"
          disabled={busy}
          onPress={onSkip}
        />
      </View>
    </View>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: spacing["5xl"], backgroundColor: colors.surface },
  title: { fontSize: fontSizes["5xl"], fontWeight: fontWeights.bold, color: colors.textPrimary, marginBottom: spacing.xl },
  warning: {
    fontSize: fontSizes.md,
    color: colors.warning,
    backgroundColor: colors.warningLight,
    padding: spacing.xl,
    borderRadius: radii.md,
    marginBottom: spacing["4xl"],
  },
  error: { color: colors.destructive, fontSize: fontSizes.md, marginBottom: spacing.xl },
  skip: { marginTop: spacing.xl },
});
