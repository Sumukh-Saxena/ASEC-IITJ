import { useThemedStyles, fontFamily } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../theme/controls';
import type { SyntheticIdentity } from '../config';
import { Button } from '../components/Button';

interface Props {
  identities: SyntheticIdentity[];
  festivalName?: string;
  signIn: (rollNumber: string, secret: string) => Promise<void>;
}

export function DebugIdentityScreen({ identities, festivalName, signIn }: Props) {
  const styles = useThemedStyles(createStyles);
  const [secret, setSecret] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const groups = new Map<string, SyntheticIdentity[]>();
  for (const identity of identities) {
    const group = [identity.role, ...identity.verticals].join(' · ');
    const people = groups.get(group) ?? [];
    people.push(identity);
    groups.set(group, people);
  }

  const submit = async () => {
    if (!selected || !secret || busy) {
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      await signIn(selected, secret);
    } catch {
      setFailed(true);
    } finally {
      setSecret('');
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={styles.title}>Debug · Synthetic identities</Text>
      {festivalName ? <Text>{festivalName}</Text> : null}
      <TextInput
        accessibilityLabel="Development secret"
        placeholder="Development secret"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        secureTextEntry
        value={secret}
        onChangeText={setSecret}
        style={styles.input}
      />
      {failed ? <Text accessibilityRole="alert">Sign-in failed. Check the sandbox and secret.</Text> : null}
      <Button label="Sign in as selected identity" onPress={submit} loading={busy}
        disabled={!selected || !secret} />
      {[...groups].map(([group, people]) => (
        <View style={styles.group} key={group}>
          <Text accessibilityRole="header" style={styles.heading}>{group}</Text>
          {people.map((person) => (
            <Button
              key={person.rollNumber}
              label={person.rollNumber === selected ? `Selected · ${person.name}` : person.name}
              onPress={() => setSelected(person.rollNumber)}
              disabled={busy}
            />
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const createStyles = ({ colors, radii, spacing, fontSizes, typography, borders, fontWeights }: ThemeSchema) => StyleSheet.create({
  content: { padding: spacing["5xl"], gap: spacing.xl },
  title: { fontSize: fontSizes["4xl"], fontWeight: fontWeights.bold },
  input: { borderWidth: borders.standard, borderColor: colors.textSubtle, borderRadius: radii.md, padding: spacing.xl },
  group: { gap: spacing.md },
  heading: { fontFamily: fontFamily(typography.display), fontSize: fontSizes.lg, fontWeight: fontWeights.semibold },
});
