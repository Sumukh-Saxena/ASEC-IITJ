import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  TextStyle,
  ViewStyle,
} from 'react-native';
import { Text } from '../theme/controls';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider';
import { minTouchTarget, resolveTheme, ThemeSchema } from '../theme/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'destructive';

export interface ButtonProps
  extends Omit<PressableProps, 'children' | 'style' | 'disabled'> {
  label: string;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

const variantPalette = ({ colors }: ThemeSchema) => ({
  primary: {
    backgroundColor: colors.primary,
    color: colors.onPrimary,
  },
  secondary: {
    backgroundColor: colors.secondary,
    color: colors.textPrimary,
  },
  destructive: {
    backgroundColor: colors.destructive,
    color: colors.onDanger,
  },
});

export function resolveButtonStyle(
  variant: ButtonVariant,
  state: { pressed?: boolean; disabled?: boolean } = {},
  theme = resolveTheme('asec-classic'),
): ViewStyle {
  const palette = variantPalette(theme)[variant];
  if (state.disabled) {
    return {
      backgroundColor: palette.backgroundColor,
      opacity: theme.opacity.disabled,
    };
  }
  return {
    backgroundColor: palette.backgroundColor,
    ...(state.pressed ? { opacity: theme.opacity.pressed } : {}),
  };
}

/**
 * Shared action button. Every variant keeps its own background colour when
 * disabled and only reduces opacity, so disabled state is consistent across
 * the app.
 */
export function Button({
  label,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
  textStyle,
  accessibilityLabel,
  accessibilityState,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isDisabled = disabled || loading;
  const palette = variantPalette(theme)[variant];

  return (
    <Pressable
      {...rest}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{
        ...accessibilityState,
        disabled: isDisabled,
        busy: loading,
      }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        resolveButtonStyle(variant, { pressed, disabled: isDisabled }, theme),
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          testID={rest.testID ? `${rest.testID}-loading` : undefined}
          color={palette.color}
        />
      ) : (
        <Text style={[styles.label, { color: palette.color }, textStyle]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const createStyles = ({ radii, spacing, fontSizes, fontWeights, typography, components, colors, borders }: ThemeSchema) => StyleSheet.create({
  base: {
    minHeight: minTouchTarget,
    borderRadius: radii.md,
    borderTopRightRadius: radii.topRight,
    borderWidth: components.button === 'outlined' ? borders.standard : 0,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing['3xl'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: fontSizes.lg,
    lineHeight: fontSizes.lg * typography.lineHeightRatio,
    fontWeight: fontWeights.semibold,
    textAlign: 'center',
  },
});
