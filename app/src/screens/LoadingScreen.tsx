import { useThemedStyles, useTheme } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '../theme/controls';

export function LoadingScreen() {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.screen}>
      <ActivityIndicator color={colors.primary} />
      <Text style={styles.text}>Loading</Text>
    </View>
  );
}

const createStyles = ({ colors, spacing, fontSizes }: ThemeSchema) => StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  text: {
    marginTop: spacing.xl,
    fontSize: fontSizes.lg,
    color: colors.textSecondary,
  },
});
