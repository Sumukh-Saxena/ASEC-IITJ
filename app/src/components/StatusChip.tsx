import React from 'react';
import { StyleSheet } from 'react-native';
import { Text } from '../theme/controls';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider';
import { StatusKind, statusTone } from '../theme/status';
import { ThemeSchema } from '../theme/tokens';

export interface StatusChipProps {
  kind: StatusKind;
  testID?: string;
}

/** Small shared status chip using the token-based status palette. */
export function StatusChip({ kind, testID }: StatusChipProps) {
  const tone = statusTone(kind, useTheme());
  const styles = useThemedStyles(createStyles);
  return (
    <Text
      testID={testID}
      style={[
        styles.chip,
        { color: tone.color, backgroundColor: tone.backgroundColor, borderColor: tone.color },
      ]}
    >
      {tone.label}
    </Text>
  );
}

const createStyles = ({ fontSizes, fontWeights, radii, spacing, components, borders }: ThemeSchema) => StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    fontSize: fontSizes.xs,
    fontWeight: fontWeights.bold,
    borderRadius: radii.md,
    borderWidth: components.badge === 'outline' ? borders.standard : 0,
    paddingHorizontal: spacing.md,
    paddingVertical: 2,
    overflow: 'hidden',
  },
});
