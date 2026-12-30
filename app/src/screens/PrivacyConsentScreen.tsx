import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../theme/controls';
import { PrivacyNoticeResponse } from '../api/contract';
import { Button } from '../components/Button';


export interface PrivacyConsentScreenProps {
  notice?: PrivacyNoticeResponse;
  error?: boolean;
  onAccept?: () => Promise<void> | void;
  onRetry?: () => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
}

export function PrivacyConsentScreen({ notice, error = false, onAccept, onRetry, onSignOut }: PrivacyConsentScreenProps) {
  const styles = useThemedStyles(createStyles);
  const [busy, setBusy] = useState(false);
  const run = async (action?: () => Promise<void> | void) => {
    if (!action || busy) return;
    setBusy(true);
    try { await action(); } finally { setBusy(false); }
  };

  if (error || !notice) {
    return (
      <View style={styles.screen}>
        <Text style={styles.title}>Could not check privacy consent</Text>
        <Text style={styles.body}>You must resolve the current privacy notice before using the app. Check your connection and retry.</Text>
        <Button
          label="Retry"
          loading={busy}
          onPress={() => run(onRetry)}
        />
        <Button
          label="Sign out"
          variant="secondary"
          disabled={busy}
          onPress={() => run(onSignOut)}
          style={styles.secondaryButton}
        />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Privacy notice</Text>
      <ScrollView style={styles.notice} accessibilityLabel="Privacy notice text">
        <Text selectable>{notice.text}</Text>
      </ScrollView>
      <Button
        label="I agree and continue"
        loading={busy}
        onPress={() => run(onAccept)}
      />
      <Button
        label="Sign out"
        variant="secondary"
        disabled={busy}
        onPress={() => run(onSignOut)}
        style={styles.secondaryButton}
      />
    </View>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: spacing["5xl"], backgroundColor: colors.surface },
  title: { fontSize: fontSizes["5xl"], fontWeight: fontWeights.bold, color: colors.textPrimary, marginBottom: spacing["3xl"] },
  body: { fontSize: fontSizes.lg, color: colors.textSecondary, marginBottom: spacing["5xl"] },
  notice: { maxHeight: '65%', borderWidth: borders.standard, borderColor: colors.border, borderRadius: radii.md, padding: spacing["3xl"], marginBottom: spacing["4xl"] },
  secondaryButton: { marginTop: spacing.md },
});
