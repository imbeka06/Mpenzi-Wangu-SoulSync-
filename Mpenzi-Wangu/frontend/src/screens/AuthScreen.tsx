import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from '@firebase/auth';
import { doc, getDoc, setDoc, runTransaction } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { useTheme } from '../context/ThemeContext';
import { Gender, GENDER_OPTIONS } from '../lib/gender';

type Mode = 'login' | 'create' | 'join';

// 6-character code without confusing characters (0/O, 1/I).
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const generateCode = () => {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
};

const authErrorMessage = (error: any): string => {
  switch (error?.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Wrong email or password.';
    case 'auth/email-already-in-use':
      return 'This email is already registered. Log in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    default:
      return error?.message || 'Something went wrong. Please try again.';
  }
};

export default function AuthScreen({
  onLoginSuccess,
}: {
  onLoginSuccess: (userId: string, coupleId: string) => void;
}) {
  const { colors } = useTheme();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [busy, setBusy] = useState(false);

  // Load the couple code from the user profile after login.
  const finishLogin = async (uid: string) => {
    const snap = await getDoc(doc(db, 'users', uid));
    const coupleId = snap.exists() ? snap.data().coupleId : '';
    if (!coupleId) {
      Alert.alert('No Couple Space', 'Create a space or join one with a partner code.');
      return;
    }
    // Check the account is still a member. A partner may have removed it.
    let removed = false;
    try {
      const cSnap = await getDoc(doc(db, 'couples', coupleId));
      const members: string[] = cSnap.exists() ? cSnap.data().members || [] : [];
      removed = !members.includes(uid);
    } catch (e: any) {
      if (e?.code === 'permission-denied') removed = true;
    }
    if (removed) {
      await setDoc(doc(db, 'users', uid), { coupleId: '' }, { merge: true }).catch(() => {});
      Alert.alert(
        'Space Ended',
        'You are no longer in that space. Create a space or join one with a partner code.'
      );
      return;
    }
    onLoginSuccess(uid, coupleId);
  };

  const handleLogin = async () => {
    const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);
    await finishLogin(userCredential.user.uid);
  };

  const handleCreate = async () => {
    const userCredential = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const uid = userCredential.user.uid;

    // Find a free couple code.
    let coupleCode = '';
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = generateCode();
      const existing = await getDoc(doc(db, 'couples', candidate));
      if (!existing.exists()) {
        coupleCode = candidate;
        break;
      }
    }
    if (!coupleCode) throw new Error('Could not create a code. Please try again.');

    const now = new Date().toISOString();
    await setDoc(doc(db, 'couples', coupleCode), {
      coupleId: coupleCode,
      ownerId: uid,
      members: [uid],
      status: 'waiting',
      genders: gender ? { [uid]: gender } : {},
      createdAt: now,
    });
    await setDoc(
      doc(db, 'users', uid),
      {
        email: userCredential.user.email,
        coupleId: coupleCode,
        gender: gender || '',
        createdAt: now,
      },
      { merge: true }
    );

    Alert.alert(
      'Space Created 💕',
      `Your couple code is ${coupleCode}. Give it to your partner to join.`
    );
    onLoginSuccess(uid, coupleCode);
  };

  const handleJoin = async () => {
    const cleanCode = code.trim().toUpperCase();
    if (cleanCode.length < 4) {
      Alert.alert('Invalid Code', 'Enter the couple code your partner shared with you.');
      return;
    }

    // Log in if the account exists; otherwise create the account first.
    let uid = '';
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);
      uid = userCredential.user.uid;
    } catch (error: any) {
      if (
        error?.code === 'auth/invalid-credential' ||
        error?.code === 'auth/user-not-found'
      ) {
        try {
          const userCredential = await createUserWithEmailAndPassword(auth, email.trim(), password);
          uid = userCredential.user.uid;
        } catch (createError: any) {
          if (createError?.code === 'auth/email-already-in-use') {
            throw new Error('This email already has an account. Check your password.');
          }
          throw createError;
        }
      } else {
        throw error;
      }
    }

    const coupleRef = doc(db, 'couples', cleanCode);
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(coupleRef);
      if (!snap.exists()) throw new Error('INVALID_CODE');
      const data = snap.data();
      const members: string[] = data.members || [];
      if (members.includes(uid)) return;
      if (members.length >= 2) throw new Error('SPACE_FULL');
      transaction.update(coupleRef, {
        members: [...members, uid],
        status: 'connected',
        genders: { ...(data.genders || {}), [uid]: gender || '' },
        connectedAt: new Date().toISOString(),
      });
    });

    await setDoc(
      doc(db, 'users', uid),
      {
        email: email.trim(),
        coupleId: cleanCode,
        gender: gender || '',
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    onLoginSuccess(uid, cleanCode);
  };

  // Developer shortcut: only in development builds. One tap, no code and no
  // form fields. Uses the dev account and a private dev space (code DEVSPC)
  // so normal users never see it.
  const handleDevLogin = async () => {
    const devEmail = process.env.EXPO_PUBLIC_DEV_EMAIL || 'dev@mpenzi-wangu.app';
    const devPassword = process.env.EXPO_PUBLIC_DEV_PASSWORD || 'MwDev#9182Space';
    setBusy(true);
    try {
      let uid = '';
      try {
        const cred = await signInWithEmailAndPassword(auth, devEmail, devPassword);
        uid = cred.user.uid;
      } catch (error: any) {
        if (
          error?.code === 'auth/invalid-credential' ||
          error?.code === 'auth/user-not-found'
        ) {
          try {
            const cred = await createUserWithEmailAndPassword(auth, devEmail, devPassword);
            uid = cred.user.uid;
          } catch (createError: any) {
            if (createError?.code === 'auth/email-already-in-use') {
              const cred = await signInWithEmailAndPassword(auth, devEmail, devPassword);
              uid = cred.user.uid;
            } else {
              throw createError;
            }
          }
        } else {
          throw error;
        }
      }

      const devCoupleId = 'DEVSPC';
      const coupleRef = doc(db, 'couples', devCoupleId);
      // Rules deny reads of a doc that does not exist yet, so try to create
      // the space first. If it already exists, verify that we own it.
      try {
        await setDoc(coupleRef, {
          coupleId: devCoupleId,
          ownerId: uid,
          members: [uid],
          status: 'connected',
          isDev: true,
          createdAt: new Date().toISOString(),
        });
      } catch (createError: any) {
        if (createError?.code !== 'permission-denied') throw createError;
        const existing = await getDoc(coupleRef);
        if (!existing.exists() || existing.data().ownerId !== uid) {
          throw new Error('DEV_SPACE_TAKEN');
        }
      }
      await setDoc(
        doc(db, 'users', uid),
        { email: devEmail, coupleId: devCoupleId, updatedAt: new Date().toISOString() },
        { merge: true }
      );
      onLoginSuccess(uid, devCoupleId);
    } catch (error: any) {
      if (error?.message === 'DEV_SPACE_TAKEN') {
        Alert.alert('Dev Space', 'The dev space is already owned by another account.');
      } else {
        const code = error?.code ? ` (${error.code})` : '';
        Alert.alert('Dev Space Error', `${error?.message || 'Could not open dev space.'}${code}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async () => {
    if (mode !== 'join' && (!email.trim() || !password)) {
      Alert.alert('Missing Fields', 'Please enter your email and password.');
      return;
    }
    if (mode === 'join' && (!email.trim() || !password || !code.trim())) {
      Alert.alert('Missing Fields', 'Please enter the couple code, email and password.');
      return;
    }
    if (mode !== 'login' && !gender) {
      Alert.alert('Choose Gender', 'Please choose Male or Female. It sets up Mwezi Care for you.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') await handleLogin();
      else if (mode === 'create') await handleCreate();
      else await handleJoin();
    } catch (error: any) {
      if (error?.message === 'INVALID_CODE') {
        Alert.alert('Wrong Code', 'No couple space uses this code. Check it and try again.');
      } else if (error?.message === 'SPACE_FULL') {
        Alert.alert('Space Full', 'This couple space already has two partners.');
      } else {
        Alert.alert('Auth Error', authErrorMessage(error));
      }
    } finally {
      setBusy(false);
    }
  };

  const modes: { key: Mode; label: string }[] = [
    { key: 'login', label: 'Log In' },
    { key: 'create', label: 'Create Space' },
    { key: 'join', label: 'Join with Code' },
  ];

  const buttonLabel =
    mode === 'login' ? 'Log In' : mode === 'create' ? 'Create Our Space' : 'Join Space';

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.headerText }]}>Mpenzi-Wangu 💕</Text>
          <Text style={[styles.subtitle, { color: colors.subText }]}>
            One private space for two partners
          </Text>

          <View style={[styles.modeRow, { backgroundColor: colors.background, borderColor: colors.border }]}>
            {modes.map((m) => {
              const active = mode === m.key;
              return (
                <TouchableOpacity
                  key={m.key}
                  style={[styles.modeBtn, active && { backgroundColor: colors.primary }]}
                  onPress={() => setMode(m.key)}
                >
                  <Text style={[styles.modeText, { color: active ? '#FFF' : colors.subText }]}>
                    {m.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {mode === 'join' && (
            <>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    color: colors.inputText,
                  },
                ]}
                placeholder="Partner's 6-character code"
                placeholderTextColor={colors.subText}
                value={code}
                onChangeText={(t) => setCode(t.toUpperCase())}
                autoCapitalize="characters"
                maxLength={6}
              />
            </>
          )}

          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                color: colors.inputText,
              },
            ]}
            placeholder="Email address"
            placeholderTextColor={colors.subText}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                color: colors.inputText,
              },
            ]}
            placeholder="Password (min 6 characters)"
            placeholderTextColor={colors.subText}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />

          {mode !== 'login' && (
            <View style={{ marginBottom: 12 }}>
              <Text style={[styles.genderLabel, { color: colors.inputText }]}>I am</Text>
              <View style={styles.genderRow}>
                {GENDER_OPTIONS.map((g) => {
                  const active = gender === g.key;
                  return (
                    <TouchableOpacity
                      key={g.key}
                      style={[
                        styles.genderBtn,
                        {
                          backgroundColor: active ? colors.primary : colors.background,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => setGender(g.key)}
                    >
                      <Text style={{ color: active ? '#FFF' : colors.inputText, fontWeight: '800', fontSize: 13 }}>
                        {g.label}
                      </Text>
                      <Text style={{ color: active ? '#FFF' : colors.subText, fontSize: 9, textAlign: 'center', marginTop: 2 }}>
                        {g.key === 'female' ? 'Logs periods' : 'Partner View only'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          <Text style={[styles.hint, { color: colors.subText }]}>
            {mode === 'create'
              ? 'You get a private code after sign up. Share it with your partner to join.'
              : mode === 'join'
              ? 'Enter the code from your partner. Each space accepts only two people.'
              : 'Log in to open your shared couple space.'}
          </Text>

          <TouchableOpacity
            style={[styles.button, { backgroundColor: colors.primary }, busy && { opacity: 0.7 }]}
            onPress={handleSubmit}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.buttonText}>{buttonLabel}</Text>
            )}
          </TouchableOpacity>

          {__DEV__ && (
            <TouchableOpacity
              style={[styles.devButton, { borderColor: colors.border }, busy && { opacity: 0.7 }]}
              onPress={handleDevLogin}
              disabled={busy}
            >
              <Text style={[styles.devButtonText, { color: colors.subText }]}>
Enter Developer Space (1 tap, no code)
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContainer: { padding: 20, justifyContent: 'center', flexGrow: 1 },
  card: {
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  title: { fontSize: 26, fontWeight: '800', textAlign: 'center' },
  subtitle: { fontSize: 13, textAlign: 'center', marginTop: 4, marginBottom: 18 },
  modeRow: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    marginBottom: 16,
  },
  modeBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  modeText: { fontSize: 11, fontWeight: '800' },
  input: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    borderWidth: 1,
    fontSize: 14,
  },
  hint: { fontSize: 11, marginBottom: 14, textAlign: 'center' },
  button: { padding: 15, borderRadius: 14, alignItems: 'center' },
  buttonText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  devButton: {
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
  },
  devButtonText: { fontSize: 12, fontWeight: '700' },
  genderLabel: { fontSize: 12, fontWeight: '800', marginBottom: 6 },
  genderRow: { flexDirection: 'row', gap: 8 },
  genderBtn: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12, borderWidth: 2, alignItems: 'center' },
});
