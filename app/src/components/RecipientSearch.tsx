import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { TextInput } from '../theme/controls';
import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';

export function useRecipientSearch() {
  const [query, setQuery] = useState('');
  return {
    query,
    setQuery,
    matches: (label: string) => label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  };
}

export function RecipientSearch({ query, setQuery }: ReturnType<typeof useRecipientSearch>) {
  const styles = useThemedStyles(createStyles);
  return <TextInput accessibilityLabel="Search eligible recipients" placeholder="Search by name"
    autoCapitalize="none" value={query} onChangeText={setQuery} style={styles.input} />;
}

const createStyles = ({ colors, radii, spacing, borders }: ThemeSchema) => StyleSheet.create({
  input: { backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: borders.standard,
    borderColor: colors.border, paddingHorizontal: spacing.xl },
});
