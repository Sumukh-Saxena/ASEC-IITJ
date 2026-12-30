import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema, minTouchTarget } from '../theme/tokens';
import React, { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Text } from '../theme/controls';
import { Button } from './Button';


export function PersonCall({ name, phone, testID }: {
  name: string;
  phone?: string | null;
  testID?: string;
}) {
  const styles = useThemedStyles(createStyles);
  const [failed, setFailed] = useState(false);
  if (!phone || !/^\+[1-9][0-9]{1,14}$/.test(phone)) {
    return <Text style={styles.note}>No number yet</Text>;
  }
  return (
    <View>
      <Button
        label="☎"
        accessibilityLabel={`Call ${name}`}
        testID={testID}
        variant="secondary"
        style={styles.circle}
        onPress={async () => {
          setFailed(false);
          try {
            await Linking.openURL(`tel:${phone}`);
          } catch {
            setFailed(true);
          }
        }}
      />
      <Text style={styles.note}>{phone}</Text>
      {failed ? <Text accessibilityRole="alert" style={styles.note}>Could not open the dialer.</Text> : null}
    </View>
  );
}

const createStyles = ({ colors, spacing }: ThemeSchema) => StyleSheet.create({
  circle: {
    width: minTouchTarget,
    height: minTouchTarget,
    borderRadius: minTouchTarget / 2,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  note: { color: colors.textPrimary, marginVertical: spacing.sm },
});
