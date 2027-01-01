import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  AppState,
} from 'react-native';
import { Lock, Fingerprint } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { LockConfig, authenticateBiometric, verifyPassword } from '../lib/appLock';
import PasswordInput from './PasswordInput';

export default function LockScreen({
  config,
  onUnlocked,
  onLogout,
}: {
  config: LockConfig;
  onUnlocked: () => void;
  onLogout?: () => void;
}) {
  const { colors } = useTheme();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const prompting = useRef(false);

  const promptBiometric = async () => {
    if (prompting.current) return;
    prompting.current = true;
    setBusy(true);
    setError('');
    const ok = await authenticateBiometric();
    prompting.current = false;
    setBusy(false);
    if (ok) {
      onUnlocked();
    } else {
      setError('Fingerprint or face not accepted. Tap the button to try again.');
    }
  };

  // Ask right away when the app opens with fingerprint lock on, but only when
  // the app is in front. A prompt started in the background can hang and keep
  // the Unlock button disabled, so ask again when the app comes back.
  useEffect(() => {
    if (config.mode !== 'biometric') return;
    let away = false;
    const run = () => {
      if (AppState.currentState === 'active') promptBiometric();
    };
    run();
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') {
        away = true;
        return;
      }
      if (away) {
        away = false;
        prompting.current = false;
        setBusy(false);
        run();
      }
    });
    return () => sub.remove();
  }, []);

  const handlePassword = async () => {
    if (!password) {
      setError('Enter your app password.');
      return;
    }
    setBusy(true);
    setError('');
    const ok = await verifyPassword(password);
    setBusy(false);
    if (ok) {
      setPassword('');
      onUnlocked();
    } else {
      setError('Wrong app password. Try again.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <View style={[styles.iconCircle, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <Lock color={colors.primary} size={34} />
        </View>
        <Text style={[styles.title, { color: colors.headerText }]}>Mpenzi-Wangu is locked</Text>
        <Text style={[styles.subtitle, { color: colors.subText }]}>
          {config.mode === 'biometric'
            ? 'Use your fingerprint or face to open your space.'
            : 'Enter your app password to open your space.'}
        </Text>

        {config.mode === 'password' && (
          <>
            <PasswordInput
              inputStyle={[
                styles.input,
                { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText },
              ]}
              iconColor={colors.subText}
              placeholder="App password"
              placeholderTextColor={colors.subText}
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              onSubmitEditing={handlePassword}
            />
            <TouchableOpacity
              style={[styles.button, { backgroundColor: colors.primary }, busy && { opacity: 0.7 }]}
              onPress={handlePassword}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.buttonText}>Unlock</Text>
              )}
            </TouchableOpacity>
          </>
        )}

        {config.mode === 'biometric' && (
          <TouchableOpacity
            style={[styles.button, { backgroundColor: colors.primary }, busy && { opacity: 0.7 }]}
            onPress={promptBiometric}
            disabled={busy}
          >
            <Fingerprint color="#FFF" size={18} />
            <Text style={styles.buttonText}>{busy ? 'Waiting for fingerprint' : 'Unlock with fingerprint'}</Text>
          </TouchableOpacity>
        )}

        {!!error && <Text style={styles.error}>{error}</Text>}

        {onLogout && (
          <TouchableOpacity style={styles.logoutLink} onPress={onLogout} disabled={busy}>
            <Text style={[styles.logoutText, { color: colors.subText }]}>
              Forgot app password? Log out and use your account password.
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: {
    width: '100%',
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
  },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 20, fontWeight: '800', textAlign: 'center' },
  subtitle: { fontSize: 13, textAlign: 'center', marginTop: 6, marginBottom: 18 },
  input: {
    width: '100%',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    fontSize: 14,
    marginBottom: 12,
  },
  button: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
    padding: 15,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  error: { color: '#E53E3E', fontSize: 12, fontWeight: '700', marginTop: 10, textAlign: 'center' },
  logoutLink: { marginTop: 16, padding: 6 },
  logoutText: { fontSize: 11, textAlign: 'center' },
});
