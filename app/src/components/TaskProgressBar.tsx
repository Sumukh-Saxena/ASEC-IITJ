import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../theme/controls';
import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';

export function TaskProgressBar({ complete, total }: { complete: number; total: number }) {
  const styles = useThemedStyles(createStyles);
  if (total === 0 || complete < 0 || complete > total) return null;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Completion" accessibilityValue={{ min: 0, max: total, now: complete }} style={styles.block}>
      <View style={styles.track}><View style={[styles.progress, { width: `${(complete / total) * 100}%` }]} /></View>
      <Text style={styles.label}>{complete} of {total} complete</Text>
    </View>
  );
}

const createStyles = ({ colors, spacing, radii, fontSizes }: ThemeSchema) => StyleSheet.create({
  block: { gap: spacing.xs, marginTop: spacing.xs },
  track: { height: spacing.md, borderRadius: radii.sm, backgroundColor: colors.secondary, overflow: 'hidden' },
  progress: { height: '100%', backgroundColor: colors.success },
  label: { color: colors.textMuted, fontSize: fontSizes.sm },
});
