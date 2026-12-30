import React, { ComponentProps } from 'react';
import { Pressable as NativePressable, StyleSheet, Text as NativeText, TextInput as NativeTextInput } from 'react-native';
import { fontFamily, useTheme } from './ThemeProvider';
import { minTouchTarget } from './tokens';

export function Text({ style, ...props }: ComponentProps<typeof NativeText>) {
  const { colors, typography } = useTheme();
  return <NativeText {...props} style={[{ color: colors.textPrimary, fontFamily: fontFamily(typography.body) }, style]} />;
}

export function TextInput({ style, ...props }: ComponentProps<typeof NativeTextInput>) {
  const { colors, typography } = useTheme();
  return <NativeTextInput placeholderTextColor={colors.textMuted} selectionColor={colors.focus} {...props}
    style={[styles.input, { color: colors.textPrimary, fontFamily: fontFamily(typography.body) }, style]} />;
}

export function Pressable({ style, ...props }: ComponentProps<typeof NativePressable>) {
  return <NativePressable {...props} style={(state) => [styles.target, typeof style === 'function' ? style(state) : style]} />;
}

const styles = StyleSheet.create({
  input: { minHeight: minTouchTarget },
  target: { minHeight: minTouchTarget, minWidth: minTouchTarget },
});
