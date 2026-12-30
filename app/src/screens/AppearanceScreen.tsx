import React, { useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Pressable, Text } from '../theme/controls';
import { festivalAppearance } from '../theme/festivalAppearance';
import { fontFamily, useAppearance, useThemedStyles } from '../theme/ThemeProvider';
import { themeRegistry, ThemeSchema } from '../theme/tokens';

const emblem = require('../../assets/branding/isekai_shift_logo.png');

export function ThemeDecoration({ theme }: { theme: ThemeSchema }) {
  if (theme.decoration === 'none') return null;
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
      style={[decorationStyles.row, { gap: theme.spacing.xs }]}>
      {theme.assets.emblem === 'isekai-emblem' && festivalAppearance.branding.showThemeEmblem ? (
        <Image source={emblem} resizeMode="contain" style={decorationStyles.emblem} />
      ) : null}
      <View style={[decorationStyles.mark, theme.decoration === 'fantasy' && decorationStyles.diamond,
        { borderWidth: theme.borders.standard, borderColor: theme.colors.border }]} />
    </View>
  );
}

const decorationStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  emblem: { width: 30, height: 30 },
  mark: { width: 18, height: 18 },
  diamond: { transform: [{ rotate: '45deg' }] },
});

export function AppearanceScreen() {
  const { theme, preference, change, ready } = useAppearance();
  const styles = useThemedStyles(createStyles);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const saving = useRef(false);
  const select = async (id: string | null) => {
    if (saving.current || !ready) return;
    saving.current = true;
    setBusy(true);
    setError(false);
    try { await change(id); }
    catch { setError(true); }
    finally { saving.current = false; setBusy(false); }
  };
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {Object.values(themeRegistry).map((preset) => (
        <Pressable key={preset.id} accessibilityRole="radio" accessibilityLabel={preset.name}
          accessibilityState={{ checked: theme.id === preset.id, disabled: busy || !ready }}
          disabled={busy || !ready} onPress={() => select(preset.id)}
          style={[styles.preview, { backgroundColor: preset.components.card === 'raised' ? preset.colors.raised : preset.colors.surface,
            borderColor: theme.id === preset.id ? preset.colors.focus : preset.colors.border,
            borderRadius: preset.radii.md, borderTopRightRadius: preset.radii.topRight,
            elevation: preset.depth.elevation, shadowColor: preset.colors.primary,
            shadowOpacity: preset.depth.shadowOpacity, shadowRadius: preset.depth.glowRadius }]}>
          <View style={styles.previewHeader}>
            <Text style={{ color: preset.colors.textPrimary, fontFamily: fontFamily(preset.typography.display), fontSize: preset.fontSizes['3xl'] }}>
              {preset.name}
            </Text>
            <ThemeDecoration theme={preset} />
          </View>
          <Text style={{ color: preset.colors.textMuted }}>{theme.id === preset.id ? 'Selected' : preset.appearance === 'dark' ? 'Dark' : 'Light'}</Text>
          <View style={styles.swatches} importantForAccessibility="no-hide-descendants">
            {[preset.colors.surfaceMuted, preset.colors.primary, preset.colors.warningAccent, preset.colors.success, preset.colors.destructive]
              .map((color) => <View key={color} style={[styles.swatch, { backgroundColor: color, borderColor: preset.colors.border }]} />)}
          </View>
        </Pressable>
      ))}
      <Button label="Reset to festival default" variant="secondary" disabled={preference === null || !ready}
        loading={busy} onPress={() => select(null)} />
      {error && <Text accessibilityRole="alert">Could not save the appearance. Try again.</Text>}
    </ScrollView>
  );
}

export function DevelopersLogScreen() {
  const { id } = useAppearance().theme;
  const styles = useThemedStyles(createStyles);
  const log = festivalAppearance.developersLog;
  const messages = [...log.messages, ...(log.themeMessages[id] ?? [])];
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {log.credits.map((name) => <Text key={name} accessibilityRole="header" style={styles.credit}>{name}</Text>)}
      {messages.map((message) => <Text key={message}>{message}</Text>)}
    </ScrollView>
  );
}

const createStyles = ({ colors, spacing, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  content: { flexGrow: 1, padding: spacing['3xl'], gap: spacing.xl, backgroundColor: colors.surfaceMuted },
  preview: { borderWidth: borders.standard, padding: spacing['3xl'], gap: spacing.md },
  previewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.xl },
  swatches: { flexDirection: 'row', gap: spacing.md },
  swatch: { width: 22, height: 18, borderWidth: borders.standard },
  credit: { fontWeight: fontWeights.bold },
});
