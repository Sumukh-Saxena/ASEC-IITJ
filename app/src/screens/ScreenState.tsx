import { useThemedStyles, useTheme } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '../theme/controls';
import { Button } from '../components/Button';
import {
  isRetryableApiError,
  LOADING_MESSAGE,
  messageForApiError,
} from './messages';

export interface ScreenStateProps {
  status: 'loading' | 'empty' | 'error';
  emptyMessage?: string;
  error?: unknown;
  onRetry?: () => void;
}

export function ScreenState({
  status,
  emptyMessage = 'Nothing here yet.',
  error,
  onRetry,
}: ScreenStateProps) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  if (status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.textPrimary} />
        <Text style={styles.message}>{LOADING_MESSAGE}</Text>
      </View>
    );
  }

  if (status === 'empty') {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>{emptyMessage}</Text>
      </View>
    );
  }

  const canRetry = Boolean(onRetry) && isRetryableApiError(error);
  return (
    <View style={styles.center}>
      <Text style={styles.errorText}>{messageForApiError(error)}</Text>
      {canRetry ? <Button label="Retry" onPress={onRetry} /> : null}
    </View>
  );
}

const createStyles = ({ colors, spacing, fontSizes }: ThemeSchema) => StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing["5xl"],
  },
  message: {
    marginTop: spacing.xl,
    fontSize: fontSizes.lg,
    color: colors.textMuted,
    textAlign: 'center',
  },
  errorText: {
    fontSize: fontSizes.lg,
    color: colors.destructive,
    textAlign: 'center',
    marginBottom: spacing["3xl"],
  },
});
