import { fontFamily, useTheme, useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema, minTouchTarget } from '../theme/tokens';
import React, { ReactNode, useEffect, useState } from 'react';
import { BackHandler, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Pressable, Text } from '../theme/controls';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ThemeDecoration } from '../screens/AppearanceScreen';
import { festivalAppearance } from '../theme/festivalAppearance';


export function Segments<Key extends string>({ items, selected, onSelect, label, bottom, sidebar, inboxCount }: {
  items: readonly Key[];
  selected: Key;
  onSelect: (key: Key) => void;
  label: string;
  bottom?: boolean;
  sidebar?: boolean;
  inboxCount?: number | null;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={[styles.segments, bottom && styles.bottom, sidebar && styles.sidebar]}>
      {items.map((item) => (
        <Pressable
          key={item}
          accessibilityRole="tab"
          accessibilityLabel={item}
          accessibilityValue={item === 'Inbox' && inboxCount !== undefined ? {
            text: inboxCount === null ? 'Unread count unavailable' : `${inboxCount} unread`,
          } : undefined}
          accessibilityState={{ selected: item === selected }}
          onPress={() => onSelect(item)}
          style={[styles.segment, sidebar && styles.sidebarItem, item === selected && styles.selected]}
        >
          <Text style={[styles.segmentLabel, item === selected && styles.selectedLabel]}>{item}{item === 'Inbox' && inboxCount ? ` (${inboxCount})` : ''}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function RetainedPanels<Key extends string>({ items, selected, render }: {
  items: readonly Key[];
  selected: Key;
  render: (item: Key, visible: boolean) => ReactNode;
}) {
  const styles = useThemedStyles(createStyles);
  const [visited, setVisited] = useState<readonly Key[]>([selected]);
  useEffect(() => {
    setVisited((previous) => previous.includes(selected) ? previous : [...previous, selected]);
  }, [selected]);
  return (
    <View style={styles.fill}>
      {items.filter((item) => item === selected || visited.includes(item)).map((item) => (
        <View
          key={item}
          style={item === selected ? styles.fill : styles.hidden}
          pointerEvents={item === selected ? 'auto' : 'none'}
          importantForAccessibility={item === selected ? 'auto' : 'no-hide-descendants'}
          accessibilityElementsHidden={item !== selected}
        >
          {render(item, item === selected)}
        </View>
      ))}
    </View>
  );
}

export function WorkspaceLayout<Key extends string>({ items, selected, onSelect, onSettings, focused, render, inboxCount }: {
  items: readonly Key[];
  selected: Key;
  onSelect: (item: Key) => void;
  onSettings: () => void;
  focused: boolean;
  inboxCount?: number | null;
  render: (item: Key, visible: boolean) => ReactNode;
}) {
  const styles = useThemedStyles(createStyles);
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const sidebar = Platform.OS === 'web' && width >= 850;
  useEffect(() => {
    if (!focused || selected === items[0]) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onSelect(items[0]);
      return true;
    });
    return () => back.remove();
  }, [focused, items, onSelect, selected]);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.header}>
        <View style={styles.headerTitle}>
          <Text accessibilityRole="header" style={styles.title}>{selected}</Text>
          {festivalAppearance.branding.showFestivalName && <Text style={styles.festival}>{festivalAppearance.identity.name}</Text>}
        </View>
        <ThemeDecoration theme={theme} />
        <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={onSettings} style={styles.settings}>
          <Text style={styles.settingsLabel}>⚙</Text>
        </Pressable>
      </View>
      {sidebar ? <View style={styles.desktop}>
        <Segments items={items} selected={selected} onSelect={onSelect} label="Main navigation" sidebar inboxCount={inboxCount} />
        <RetainedPanels items={items} selected={selected} render={render} />
      </View> : <>
        <RetainedPanels items={items} selected={selected} render={render} />
        <Segments items={items} selected={selected} onSelect={onSelect} label="Main navigation" bottom inboxCount={inboxCount} />
      </>}
    </SafeAreaView>
  );
}

const createStyles = ({ colors, spacing, fontSizes, borders, typography, fontWeights, components, depth, decoration }: ThemeSchema) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceMuted },
  fill: { flex: 1 },
  // Preserve the bounds of hidden lists so the native scroll view retains its offset.
  hidden: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing['3xl'], paddingRight: spacing.md,
    borderBottomWidth: borders.standard, borderColor: decoration === 'fantasy' ? colors.border : colors.borderLight,
    backgroundColor: colors.surface, elevation: depth.elevation, shadowColor: colors.primary,
    shadowOpacity: depth.shadowOpacity, shadowRadius: depth.glowRadius },
  headerTitle: { flex: 1 },
  title: { color: colors.textPrimary, fontSize: fontSizes['5xl'], fontWeight: fontWeights.bold, fontFamily: fontFamily(typography.display) },
  festival: { color: colors.warningAccent, fontSize: fontSizes.sm },
  settings: { minHeight: minTouchTarget, minWidth: minTouchTarget, alignItems: 'center', justifyContent: 'center' },
  settingsLabel: { color: colors.primary, fontSize: fontSizes["5xl"] },
  segments: { flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: borders.standard, borderColor: colors.borderLight },
  bottom: { borderTopWidth: borders.standard, borderBottomWidth: 0 },
  desktop: { flex: 1, flexDirection: 'row' },
  sidebar: { width: 168, flexDirection: 'column', borderRightWidth: borders.standard },
  sidebarItem: { flex: 0, alignItems: 'flex-start', paddingHorizontal: spacing['3xl'] },
  segment: { flex: 1, minHeight: minTouchTarget, paddingHorizontal: spacing.xs, paddingVertical: spacing.md, alignItems: 'center', justifyContent: 'center', borderBottomWidth: borders.accent, borderColor: colors.surface },
  selected: { borderColor: colors.primary, backgroundColor: components.navigation === 'tinted' ? colors.primaryLight : colors.surface },
  segmentLabel: { color: colors.textMuted, textAlign: 'center', fontWeight: fontWeights.semibold },
  selectedLabel: { color: colors.primary },
});
