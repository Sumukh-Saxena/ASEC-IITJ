import React from 'react';
import { createNavigatorFactory, StackRouter, useNavigationBuilder } from '@react-navigation/native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../src/theme/ThemeProvider';

function BrowserStack({ initialRouteName, children, screenOptions, screenListeners }) {
  const { state, descriptors, NavigationContent, navigation } = useNavigationBuilder(StackRouter, {
    initialRouteName, children, screenOptions, screenListeners,
  });
  const theme = useTheme();
  const current = state.routes[state.index];
  const options = descriptors[current.key].options;
  return (
    <NavigationContent>
      <View style={[styles.flex, { backgroundColor: theme.colors.surface }]}>
        {options.headerShown !== false && (
          <View style={[styles.header, { borderColor: theme.colors.borderLight }]}>
            {navigation.canGoBack() && (
              <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={navigation.goBack}
                style={styles.back}>
                <Text style={{ color: theme.colors.primary }}>Back</Text>
              </Pressable>
            )}
            <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.textPrimary }]}>
              {options.title ?? current.name}
            </Text>
          </View>
        )}
        {state.routes.map((route) => (
          <View key={route.key} style={route.key === current.key ? styles.flex : styles.hidden}>
            {descriptors[route.key].render()}
          </View>
        ))}
      </View>
    </NavigationContent>
  );
}

export const createNativeStackNavigator = createNavigatorFactory(BrowserStack);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { display: 'none' },
  header: {
    flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 12,
    paddingHorizontal: 16, borderBottomWidth: 1,
  },
  back: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  title: { fontWeight: '700' },
});
