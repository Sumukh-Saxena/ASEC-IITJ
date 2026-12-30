import { useThemedStyles } from '../theme/ThemeProvider';
import { ThemeSchema } from '../theme/tokens';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../theme/controls';
import { Button } from '../components/Button';
import { ApiError } from '../api/errors';
import {
  NETWORK_MESSAGE,
  RATE_LIMIT_MESSAGE,
  SERVER_MESSAGE,
  SIGN_IN_FAILED_MESSAGE,
} from './messages';

export interface SignInFlowProps {
  signInWithGoogle: (idToken: string) => Promise<void>;
  /** Obtains a Firebase Google ID token from the configured Google/Firebase SDK. */
  getGoogleIdToken?: () => Promise<string>;
  startBrowserSignIn?: () => Promise<void>;
  browserSignInMessage?: string;
}

const UNKNOWN_PERSON_MESSAGE = 'Ask your AH to add you';

function messageForGoogleSignInError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.kind === 'forbidden') {
      return UNKNOWN_PERSON_MESSAGE;
    }
    if (error.kind === 'network' || error.kind === 'timeout') {
      return NETWORK_MESSAGE;
    }
    if (error.kind === 'rate_limited') {
      return RATE_LIMIT_MESSAGE;
    }
    if (error.kind === 'server') {
      return SERVER_MESSAGE;
    }
  }
  return SIGN_IN_FAILED_MESSAGE;
}

/**
 * Google Sign-In screen (Firebase Auth, OD-F-2 / FR-ROS-03).
 * Replaces the removed Discord OTP flow.
 */
export function SignInFlow({
  signInWithGoogle,
  getGoogleIdToken,
  startBrowserSignIn,
  browserSignInMessage,
}: SignInFlowProps) {
  const styles = useThemedStyles(createStyles);
  const [message, setMessage] = useState<string | null>(browserSignInMessage ?? null);
  const [busy, setBusy] = useState(false);

  const handleSignIn = async () => {
    setBusy(true);
    setMessage(null);
    try {
      if (startBrowserSignIn) {
        await startBrowserSignIn();
        return;
      }
      if (!getGoogleIdToken) {
        setMessage('Google Sign-In is not configured on this build.');
        return;
      }
      const idToken = await getGoogleIdToken();
      await signInWithGoogle(idToken);
    } catch (error) {
      setMessage(messageForGoogleSignInError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>ASEC sign in</Text>
      <Text style={styles.body}>
        Sign in with your institute Google account.
      </Text>

      {message ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {message}
        </Text>
      ) : null}

      <Button
        label="Sign in with Google"
        loading={busy}
        onPress={handleSignIn}
      />
    </View>
  );
}

const createStyles = ({ colors, spacing, fontSizes, fontWeights }: ThemeSchema) => StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing["5xl"],
    backgroundColor: colors.surface,
  },
  title: {
    fontSize: fontSizes["6xl"],
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
    marginBottom: spacing.xl,
  },
  body: {
    fontSize: fontSizes.lg,
    color: colors.textSecondary,
    marginBottom: spacing["4xl"],
  },
  error: {
    color: colors.destructive,
    fontSize: fontSizes.md,
    marginBottom: spacing.xl,
  },
});
