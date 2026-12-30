import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../theme/controls';
import { Button } from '../components/Button';
import { ApiError } from '../api/errors';
import { messageForApiError } from './messages';

export interface PhoneOnboardingScreenProps {
  savePhone: (phone: string) => Promise<void>;
  defaultCountryCode?: string;
}

/**
 * Mandatory volunteer phone onboarding step after optional Connect Discord
 * (OD-F-7, FR-ROS-08, FR-UI-11). Defaults to +91.
 */
export function PhoneOnboardingScreen({
  savePhone,
  defaultCountryCode = '+91',
}: PhoneOnboardingScreenProps) {
  const styles = useThemedStyles(createStyles);
  const [phone, setPhone] = useState(defaultCountryCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const cleaned = phone.trim().replace(/[\s-]/g, '');
    const normalized = cleaned.startsWith('+')
      ? cleaned
      : cleaned.length === 10 && /^\d+$/.test(cleaned)
        ? `${defaultCountryCode}${cleaned}`
        : `+${cleaned}`;

    if (!/^\+\d{7,15}$/.test(normalized)) {
      setError('Enter a valid phone number.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await savePhone(normalized);
    } catch (caught) {
      if (caught instanceof ApiError && caught.kind === 'conflict') {
        setError('That phone number is already in use by another active member.');
      } else {
        setError(messageForApiError(caught));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Enter your phone number</Text>
      <Text style={styles.body}>
        Your team leads use this number to reach you during the fest. Default
        country code is {defaultCountryCode}.
      </Text>

      <TextInput
        accessibilityLabel="Phone number"
        keyboardType="phone-pad"
        onChangeText={setPhone}
        placeholder="+91 98765 43210"
        style={styles.input}
        value={phone}
      />

      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <Button label="Save and continue" loading={busy} onPress={submit} />
    </View>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: spacing["5xl"], backgroundColor: colors.surface },
  title: { fontSize: fontSizes["5xl"], fontWeight: fontWeights.bold, color: colors.textPrimary, marginBottom: spacing.xl },
  body: { fontSize: fontSizes.base, color: colors.textSecondary, marginBottom: spacing["3xl"] },
  input: {
    borderWidth: borders.standard,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    fontSize: fontSizes["2xl"],
    color: colors.textPrimary,
    marginBottom: spacing.xl,
  },
  error: { color: colors.destructive, fontSize: fontSizes.md, marginBottom: spacing.xl },
});
