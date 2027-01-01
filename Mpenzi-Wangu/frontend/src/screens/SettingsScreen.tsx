import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Image,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Camera, Save, Check, LogOut, Users, UserMinus, EyeOff, User, Lock, Fingerprint, Bell } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { doc, getDoc, setDoc, updateDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useTheme, ThemeKey, THEMES } from '../context/ThemeContext';
import { getAppIconName, isIconSwitchAvailable, setAppIcon } from '../lib/appIcon';
import { Gender, GENDER_OPTIONS, genderOf } from '../lib/gender';
import PasswordInput from '../components/PasswordInput';
import { DEV_SPACES, DevPersona, openDevPersona } from '../lib/devSpaces';
import { LockMode, getLockConfig, isBiometricAvailable, setLockOff, setBiometricLock, setPasswordLock } from '../lib/appLock';
import { pauseAppLock, resumeAppLock } from '../lib/lockPause';
import { getNotifyEnabled, setNotifyEnabled } from '../lib/notifyPref';
import { setPushNotifyEnabled } from '../lib/notifications';

export default function SettingsScreen({
  userId,
  coupleId,
  onLogout,
  onDevSwitch,
  onSpaceLeft,
}: {
  userId: string;
  coupleId: string;
  onLogout?: () => void;
  onDevSwitch?: (userId: string, coupleId: string) => void;
  onSpaceLeft?: () => void;
}) {
  const { themeKey, setThemeKey, colors } = useTheme();

  const [displayName, setDisplayName] = useState('');
  const [aboutBio, setAboutBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [savedGender, setSavedGender] = useState<Gender | ''>('');
  const [userEmail, setUserEmail] = useState('');
  const [devBusy, setDevBusy] = useState('');
  const [saving, setSaving] = useState(false);
  const [members, setMembers] = useState<string[]>([]);
  const [genders, setGenders] = useState<Record<string, string>>({});
  const [spaceStatus, setSpaceStatus] = useState('');
  const [spaceBusy, setSpaceBusy] = useState(false);
  const [iconName, setIconName] = useState<string | null>(null);
  const [iconBusy, setIconBusy] = useState(false);
  const [iconAvailable, setIconAvailable] = useState(false);
  const [lockMode, setLockMode] = useState<LockMode>('off');
  const [bioAvailable, setBioAvailable] = useState(false);
  const [showPasswordSetup, setShowPasswordSetup] = useState(false);
  const [lockPassword, setLockPassword] = useState('');
  const [lockConfirm, setLockConfirm] = useState('');
  const [lockBusy, setLockBusy] = useState(false);
  const [notifyOn, setNotifyOn] = useState(true);

  const themeOptions: { key: ThemeKey; name: string; color: string; darkText?: boolean }[] = [
    { key: 'system', name: 'System Default 📱', color: '#E5E7EB', darkText: true },
    { key: 'light', name: 'Light ☀️', color: '#FFFFFF', darkText: true },
    { key: 'dark', name: 'Dark 🌙', color: '#1F2937' },
    { key: 'pink', name: 'Soft Pink 💕', color: '#FF6B8B' },
    { key: 'gold', name: 'Royal Gold 👑', color: '#D4AF37' },
    { key: 'blue', name: 'Ocean Blue 🌊', color: '#3182CE' },
    { key: 'green', name: 'Emerald Green 🌿', color: '#10B981' },
    { key: 'lavender', name: 'Lavender Dream 💜', color: '#8B5CF6' },
  ];

  useEffect(() => {
    let isMounted = true;
    const fetchProfile = async () => {
      try {
        const docRef = doc(db, 'users', userId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists() && isMounted) {
          const data = docSnap.data();
          if (data.displayName) setDisplayName(data.displayName);
          if (data.aboutBio) setAboutBio(data.aboutBio);
          if (data.avatarUrl) setAvatarUrl(data.avatarUrl);
          setGender(genderOf(data.gender));
          setSavedGender(genderOf(data.gender));
          setUserEmail(data.email || '');
          if (data.themeKey === 'system' || data.themeKey in THEMES) {
            setThemeKey(data.themeKey);
          }
        }
      } catch (e) {
        console.log('Error fetching profile:', e);
      }
    };
    fetchProfile();
    return () => {
      isMounted = false;
    };
  }, [userId]);

  // Watch the couple space so the partner section updates live.
  useEffect(() => {
    if (!coupleId) return;
    const unsub = onSnapshot(
      doc(db, 'couples', coupleId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setMembers(data.members || []);
          setGenders(data.genders || {});
          setSpaceStatus(data.status || '');
        }
      },
      () => {}
    );
    return unsub;
  }, [coupleId]);

  const partnerId = members.find((m) => m !== userId) || '';
  const devSpace = __DEV__ ? DEV_SPACES.find((s) => s.code === coupleId) : undefined;
  const effectiveGender = savedGender || genderOf(genders[userId]);

  const handleDevSwitch = async (persona: DevPersona) => {
    if (!devSpace) return;
    setDevBusy(persona.id);
    try {
      const result = await openDevPersona(devSpace, persona);
      onDevSwitch?.(result.uid, result.coupleId);
    } catch (error: any) {
      Alert.alert('Dev Switch Error', error?.message || 'Could not switch persona.');
    } finally {
      setDevBusy('');
    }
  };

  useEffect(() => {
    setIconAvailable(isIconSwitchAvailable());
    setIconName(getAppIconName());
  }, []);

  useEffect(() => {
    getLockConfig()
      .then((c) => setLockMode(c.mode))
      .catch(() => {});
    isBiometricAvailable()
      .then(setBioAvailable)
      .catch(() => {});
  }, []);

  // Load the phone notification switch.
  useEffect(() => {
    getNotifyEnabled()
      .then(setNotifyOn)
      .catch(() => {});
  }, []);

  const handleNotifyToggle = async (next: boolean) => {
    setNotifyOn(next);
    await setNotifyEnabled(next);
    await setPushNotifyEnabled(userId, coupleId, next);
  };

  const handleLockOff = async () => {
    setLockBusy(true);
    try {
      await setLockOff();
      setLockMode('off');
      setShowPasswordSetup(false);
      Alert.alert('App Lock Off', 'The app will open as usual now.');
    } catch (e: any) {
      Alert.alert('Lock Error', e?.message || 'Could not change the lock.');
    } finally {
      setLockBusy(false);
    }
  };

  const handleLockBiometric = async () => {
    if (!bioAvailable) {
      Alert.alert(
        'Fingerprint Not Set Up',
        'This phone has no fingerprint or face set up. Set it in the phone settings first, or use an app password.'
      );
      return;
    }
    setLockBusy(true);
    try {
      await setBiometricLock();
      setLockMode('biometric');
      setShowPasswordSetup(false);
      Alert.alert('Fingerprint Lock On', 'The app will ask for your fingerprint or face when you open it.');
    } catch (e: any) {
      Alert.alert('Lock Error', e?.message || 'Could not turn on fingerprint lock.');
    } finally {
      setLockBusy(false);
    }
  };

  const handleLockPassword = async () => {
    if (lockPassword.length < 4) {
      Alert.alert('Password Too Short', 'Use at least 4 characters for the app password.');
      return;
    }
    if (lockPassword !== lockConfirm) {
      Alert.alert('Passwords Do Not Match', 'Type the same app password in both boxes.');
      return;
    }
    setLockBusy(true);
    try {
      await setPasswordLock(lockPassword);
      setLockMode('password');
      setLockPassword('');
      setLockConfirm('');
      setShowPasswordSetup(false);
      Alert.alert('Password Lock On', 'The app will ask for this app password when you open it.');
    } catch (e: any) {
      Alert.alert('Lock Error', e?.message || 'Could not set the app password.');
    } finally {
      setLockBusy(false);
    }
  };

  const chooseIcon = async (name: 'Notes' | null) => {
    if (!isIconSwitchAvailable()) {
      Alert.alert(
        'Installed app only',
        'Changing the app icon needs the installed app build. It does not work in Expo Go. Build the app with a native build, then try again.'
      );
      return;
    }
    setIconBusy(true);
    try {
      await setAppIcon(name);
      setIconName(getAppIconName());
      Alert.alert(
        'App icon changed',
        name === 'Notes'
          ? 'The app now looks like a simple Notes app on your home screen.'
          : 'The app uses its normal icon again.'
      );
    } catch (error: any) {
      Alert.alert('Icon Error', error?.message || 'Could not change the app icon.');
    } finally {
      setIconBusy(false);
    }
  };

  const pickImage = async () => {
    // The phone gallery and permission dialogs send the app to the background.
    // Pause the app lock so the fingerprint screen does not cover the picker.
    pauseAppLock();
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        Alert.alert('Permission Needed', 'Gallery access is required.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.25,
        base64: true,
      });

      const asset = !result.canceled ? result.assets[0] : null;
      if (asset?.base64) {
        // Small photo stored inside the profile, so the partner can see it on any phone.
        if (asset.base64.length > 600000) {
          Alert.alert('Photo Too Large', 'Choose a smaller photo or crop it more.');
        } else {
          const mime = asset.mimeType || 'image/jpeg';
          setAvatarUrl(`data:${mime};base64,${asset.base64}`);
        }
      } else if (asset?.uri) {
        Alert.alert('Photo Not Saved', 'Could not read this photo. Try another one.');
      }
    } catch (e: any) {
      Alert.alert('Photo Error', e?.message || 'Could not open the gallery.');
    } finally {
      resumeAppLock();
    }
  };

  const handleRemovePartner = () => {
    if (!partnerId) return;
    Alert.alert(
      'Remove partner',
      'Your partner will lose access to this space and all shared data at once. You keep the space and the code. Your partner can join again with the code.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove partner',
          style: 'destructive',
          onPress: async () => {
            setSpaceBusy(true);
            try {
              const nextGenders: Record<string, string> = {};
              Object.keys(genders).forEach((k) => {
                if (k === userId) nextGenders[k] = genders[k];
              });
              await updateDoc(doc(db, 'couples', coupleId), {
                members: [userId],
                status: 'waiting',
                ownerId: userId,
                genders: nextGenders,
              });
              Alert.alert('Partner removed', 'Your space is waiting for a partner. Share the code to add again.');
            } catch (error: any) {
              Alert.alert('Error', error?.message || 'Could not remove partner.');
            } finally {
              setSpaceBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleLeaveSpace = () => {
    Alert.alert(
      'Leave space',
      'You will lose access to this space and all shared data. Your partner keeps the space and code. You can join again later with the code.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            setSpaceBusy(true);
            try {
              const remaining = members.filter((m) => m !== userId);
              const nextGenders: Record<string, string> = {};
              remaining.forEach((m) => {
                if (genders[m]) nextGenders[m] = genders[m];
              });
              if (remaining.length > 0) {
                await updateDoc(doc(db, 'couples', coupleId), {
                  members: remaining,
                  status: 'waiting',
                  ownerId: remaining[0],
                  genders: nextGenders,
                });
              }
              await setDoc(doc(db, 'users', userId), { coupleId: '' }, { merge: true });
              onSpaceLeft?.();
            } catch (error: any) {
              Alert.alert('Error', error?.message || 'Could not leave space.');
            } finally {
              setSpaceBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      const validAvatar =
        avatarUrl.startsWith('http') || avatarUrl.startsWith('data:image')
          ? avatarUrl
          : '';

      const nextGender = effectiveGender || gender;
      const userRef = doc(db, 'users', userId);
      await setDoc(
        userRef,
        {
          displayName: displayName || 'My Mpenzi',
          aboutBio: aboutBio || 'In love 💕',
          avatarUrl: validAvatar,
          themeKey,
          coupleId,
          gender: nextGender || '',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      // Gender is chosen at sign-up only. If an old account has no gender yet,
      // save it once, and update only this user's key in the shared map.
      if (!effectiveGender && gender && coupleId) {
        await updateDoc(doc(db, 'couples', coupleId), {
          [`genders.${userId}`]: gender,
        }).catch(() => {});
        setSavedGender(gender);
      }

      Alert.alert('Success 💕', 'Profile saved.');
    } catch (error: any) {
      Alert.alert('Save Error', error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.headerTitle, { color: colors.headerText }]}>Settings</Text>
      <Text style={[styles.headerSubtitle, { color: colors.subText }]}>
        Space code: {coupleId} · share it with your partner
      </Text>

      {/* Avatar Card */}
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <TouchableOpacity style={styles.avatarWrapper} onPress={pickImage}>
          {avatarUrl ? (
            <Image
              source={{ uri: avatarUrl }}
              style={[styles.avatarImage, { borderColor: colors.primary }]}
            />
          ) : (
            <View
              style={[
                styles.avatarImage,
                styles.avatarPlaceholder,
                { borderColor: colors.primary, backgroundColor: colors.background },
              ]}
            >
              <User color={colors.primary} size={34} />
            </View>
          )}
          <View style={[styles.cameraBadge, { backgroundColor: colors.primary }]}>
            <Camera color="#FFF" size={16} />
          </View>
        </TouchableOpacity>
        <Text style={[styles.pickText, { color: colors.primary }]}>
          Tap picture to choose photo from gallery, then tap Save Changes
        </Text>
      </View>

      {/* Couple space: partner add / remove */}
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border, alignItems: 'stretch' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Users color={colors.primary} size={18} />
          <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 15 }}>Couple space</Text>
        </View>
        <Text style={[styles.spaceCode, { color: colors.primary }]}>{coupleId}</Text>
        <Text style={[styles.label, { color: colors.inputText }]}>
          {partnerId
            ? 'Partner connected. Share settings live in Mwezi Care → Learn.'
            : 'No partner yet. Share this code. Your partner enters it in "Join with Code".'}
        </Text>
        <Text style={[styles.themeHint, { color: colors.subText }]}>
          {spaceStatus === 'connected'
            ? 'Status: connected (2 people)'
            : 'Status: waiting for a partner'}
        </Text>
        <Text style={[styles.themeHint, { color: colors.subText }]}>
          To add a partner again: ask them to log in and tap "Join with Code", then enter this code. One space holds only two people.
        </Text>

        {partnerId ? (
          <TouchableOpacity
            style={[styles.dangerBtn, { borderColor: '#E53E3E' }, spaceBusy && { opacity: 0.6 }]}
            onPress={handleRemovePartner}
            disabled={spaceBusy}
          >
            <UserMinus color="#E53E3E" size={16} />
            <Text style={styles.dangerBtnText}>Remove partner from space</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={[styles.dangerBtn, { borderColor: '#E53E3E' }, spaceBusy && { opacity: 0.6 }]}
          onPress={handleLeaveSpace}
          disabled={spaceBusy}
        >
          <LogOut color="#E53E3E" size={16} />
          <Text style={styles.dangerBtnText}>Leave space</Text>
        </TouchableOpacity>
      </View>

      {/* Profile Form */}
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <Text style={[styles.label, { color: colors.inputText }]}>Display Name / Pet Name</Text>
        <TextInput
          style={[
            styles.input,
            { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText },
          ]}
          placeholder="e.g. Honey / Sweetheart"
          placeholderTextColor={colors.subText}
          value={displayName}
          onChangeText={setDisplayName}
        />

        <Text style={[styles.label, { color: colors.inputText }]}>About / Status Bio</Text>
        <TextInput
          style={[
            styles.input,
            styles.bioInput,
            { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText },
          ]}
          placeholder="e.g. Always yours 💕 | Thinking of you 🌸"
          placeholderTextColor={colors.subText}
          multiline
          numberOfLines={3}
          value={aboutBio}
          onChangeText={setAboutBio}
        />
      </View>

      {/* Gender */}
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border, alignItems: 'stretch' }]}>
        <Text style={[styles.label, { color: colors.inputText }]}>I am</Text>
        <Text style={[styles.themeHint, { color: colors.subText }]}>
          {effectiveGender
            ? 'Gender is chosen when you create or join a space. It does not change later.'
            : 'Choose your gender once. A female logs her own periods in Mwezi Care. A male has no periods and opens Partner View.'}
        </Text>
        <View style={styles.iconRow}>
          {GENDER_OPTIONS.map((g) => {
            const shown = effectiveGender || gender;
            const active = shown === g.key;
            return (
              <TouchableOpacity
                key={g.key}
                disabled={!!effectiveGender}
                style={[
                  styles.iconBtn,
                  {
                    borderColor: active ? colors.primary : colors.border,
                    backgroundColor: active ? colors.primary : colors.background,
                    opacity: effectiveGender && !active ? 0.5 : 1,
                  },
                ]}
                onPress={() => setGender(g.key)}
              >
                <Text style={{ color: active ? '#FFF' : colors.inputText, fontWeight: '800', fontSize: 13 }}>
                  {g.label}
                </Text>
                {active && <Check color="#FFF" size={15} />}
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Developer persona switch: dev builds only, when in a dev test space */}
      {__DEV__ && devSpace && (
        <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border, alignItems: 'stretch' }]}>
          <Text style={[styles.label, { color: colors.inputText }]}>Dev persona switch</Text>
          <Text style={[styles.themeHint, { color: colors.subText }]}>Tap a person to log in as them in this space. Test chat, calls and Mwezi Care from both sides.</Text>
          <View style={styles.iconRow}>
            {devSpace.personas.map((p) => {
              const isCurrent = !!userEmail && userEmail.toLowerCase() === p.email.toLowerCase();
              return (
                <TouchableOpacity
                  key={p.id}
                  disabled={!!devBusy || isCurrent}
                  style={[
                    styles.iconBtn,
                    {
                      flexDirection: 'column',
                      gap: 2,
                      borderColor: isCurrent ? colors.primary : colors.border,
                      backgroundColor: isCurrent ? colors.primary : colors.background,
                      opacity: devBusy && devBusy !== p.id ? 0.5 : 1,
                    },
                  ]}
                  onPress={() => handleDevSwitch(p)}
                >
                  <Text style={{ color: isCurrent ? '#FFF' : colors.inputText, fontWeight: '800', fontSize: 12 }}>
                    {p.name}
                  </Text>
                  <Text style={{ color: isCurrent ? '#FFF' : colors.subText, fontSize: 9, fontWeight: '700' }}>
                    {p.gender === 'male' ? 'Male' : 'Female'}{isCurrent ? ' · you' : ''}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* Theme Picker */}
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <Text style={[styles.label, { color: colors.inputText }]}>App Theme</Text>
        <Text style={[styles.themeHint, { color: colors.subText }]}>
          System Default follows your phone's light or dark setting.
        </Text>
        <View style={styles.themeGrid}>
          {themeOptions.map((t) => {
            const isSelected = themeKey === t.key;
            const textColor = t.darkText ? '#111827' : '#FFFFFF';
            return (
              <TouchableOpacity
                key={t.key}
                style={[
                  styles.themeChip,
                  { backgroundColor: t.color, borderColor: isSelected ? colors.primary : 'transparent' },
                ]}
                onPress={() => setThemeKey(t.key)}
              >
                <Text style={[styles.themeChipText, { color: textColor }]}>{t.name}</Text>
                {isSelected && <Check color={textColor} size={16} />}
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* App lock: fingerprint or app password on this phone */}
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border, alignItems: 'stretch' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Lock color={colors.primary} size={18} />
          <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 15 }}>App Lock (this phone)</Text>
        </View>
        <Text style={[styles.themeHint, { color: colors.subText, marginTop: 8 }]}>
          Turn security on to ask for your fingerprint or face, or an app password, when you open the app. Turn it off to open the app as usual.
        </Text>
        <Text style={[styles.themeHint, { color: colors.subText }]}>
          {lockMode === 'off'
            ? 'Current: Off — opens as usual'
            : lockMode === 'biometric'
            ? 'Current: On — fingerprint / face'
            : 'Current: On — app password'}
        </Text>
        <View style={styles.iconRow}>
          <TouchableOpacity
            style={[
              styles.iconBtn,
              { borderColor: lockMode === 'off' ? colors.primary : colors.border, backgroundColor: colors.background },
            ]}
            onPress={handleLockOff}
            disabled={lockBusy}
          >
            <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 12 }}>Off</Text>
            {lockMode === 'off' && <Check color={colors.primary} size={15} />}
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.iconBtn,
              { borderColor: lockMode === 'biometric' ? colors.primary : colors.border, backgroundColor: colors.background },
            ]}
            onPress={handleLockBiometric}
            disabled={lockBusy}
          >
            <Fingerprint color={lockMode === 'biometric' ? colors.primary : colors.inputText} size={15} />
            <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 12 }}>Fingerprint</Text>
            {lockMode === 'biometric' && <Check color={colors.primary} size={15} />}
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.iconBtn,
              { borderColor: lockMode === 'password' ? colors.primary : colors.border, backgroundColor: colors.background },
            ]}
            onPress={() => setShowPasswordSetup(true)}
            disabled={lockBusy}
          >
            <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 12 }}>Password</Text>
            {lockMode === 'password' && <Check color={colors.primary} size={15} />}
          </TouchableOpacity>
        </View>
        {!bioAvailable && (
          <Text style={[styles.themeHint, { color: colors.subText, marginTop: 8 }]}>
            No fingerprint or face is set up on this phone. Use an app password, or set up fingerprint in phone settings.
          </Text>
        )}
        {(showPasswordSetup || lockMode === 'password') && (
          <View style={{ marginTop: 10 }}>
            <Text style={[styles.themeHint, { color: colors.subText }]}>
              {lockMode === 'password'
                ? 'Type a new app password below to change it.'
                : 'Choose an app password for this phone. It is not your email password.'}
            </Text>
            <PasswordInput
              inputStyle={[
                styles.input,
                { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText },
              ]}
              iconColor={colors.subText}
              placeholder="App password (min 4 characters)"
              placeholderTextColor={colors.subText}
              value={lockPassword}
              onChangeText={setLockPassword}
              autoCapitalize="none"
            />
            <PasswordInput
              inputStyle={[
                styles.input,
                { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText },
              ]}
              iconColor={colors.subText}
              placeholder="Repeat app password"
              placeholderTextColor={colors.subText}
              value={lockConfirm}
              onChangeText={setLockConfirm}
              autoCapitalize="none"
            />
            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: colors.primary }, lockBusy && { opacity: 0.7 }]}
              onPress={handleLockPassword}
              disabled={lockBusy}
            >
              {lockBusy ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.saveBtnText}>Save Password Lock</Text>
              )}
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Phone notifications on/off */}
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border, alignItems: 'stretch' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Bell color={colors.primary} size={18} />
          <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 15 }}>Phone Notifications</Text>
        </View>
        <Text style={[styles.themeHint, { color: colors.subText, marginTop: 8 }]}>
          When on, your phone shows messages, notes, music, gallery and Mwezi updates even when the app is closed.
        </Text>
        <Text style={[styles.themeHint, { color: colors.subText }]}>
          {notifyOn ? 'Current: On — phone can notify you' : 'Current: Off — no phone notifications'}
        </Text>
        <View style={styles.iconRow}>
          <TouchableOpacity
            style={[
              styles.iconBtn,
              { borderColor: notifyOn ? colors.primary : colors.border, backgroundColor: colors.background },
            ]}
            onPress={() => handleNotifyToggle(true)}
          >
            <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 12 }}>On</Text>
            {notifyOn && <Check color={colors.primary} size={15} />}
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.iconBtn,
              { borderColor: !notifyOn ? colors.primary : colors.border, backgroundColor: colors.background },
            ]}
            onPress={() => handleNotifyToggle(false)}
          >
            <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 12 }}>Off</Text>
            {!notifyOn && <Check color={colors.primary} size={15} />}
          </TouchableOpacity>
        </View>
      </View>

      {/* Disguised app icon */}
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border, alignItems: 'stretch' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <EyeOff color={colors.primary} size={18} />
          <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 15 }}>Disguised app icon</Text>
        </View>
        <Text style={[styles.themeHint, { color: colors.subText, marginTop: 8 }]}>
          Change the icon on your home screen to a plain "Notes" icon, so the app is private in public.
        </Text>
        <Text style={[styles.themeHint, { color: colors.subText }]}>
          {iconAvailable
            ? `Current icon: ${iconName || 'Default'}`
            : 'Needs the installed native build. It does not work in Expo Go.'}
        </Text>
        <View style={styles.iconRow}>
          <TouchableOpacity
            style={[
              styles.iconBtn,
              { borderColor: !iconName ? colors.primary : colors.border, backgroundColor: colors.background },
            ]}
            onPress={() => chooseIcon(null)}
            disabled={iconBusy}
          >
            <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 12 }}>Default</Text>
            {!iconName && <Check color={colors.primary} size={15} />}
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.iconBtn,
              { borderColor: iconName === 'Notes' ? colors.primary : colors.border, backgroundColor: colors.background },
            ]}
            onPress={() => chooseIcon('Notes')}
            disabled={iconBusy}
          >
            <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 12 }}>Notes (discreet)</Text>
            {iconName === 'Notes' && <Check color={colors.primary} size={15} />}
          </TouchableOpacity>
        </View>
      </View>

      {/* Save Button */}
      <TouchableOpacity
        style={[styles.saveBtn, { backgroundColor: colors.primary }]}
        onPress={handleSaveProfile}
        disabled={saving}
      >
        {saving ? (
          <ActivityIndicator color="#FFF" />
        ) : (
          <>
            <Save color="#FFF" size={18} />
            <Text style={styles.saveBtnText}>Save Changes</Text>
          </>
        )}
      </TouchableOpacity>

      {onLogout && (
        <TouchableOpacity
          style={[styles.logoutBtn, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
          onPress={onLogout}
        >
          <LogOut color="#E53E3E" size={18} />
          <Text style={styles.logoutBtnText}>Log Out</Text>
        </TouchableOpacity>
      )}

      <Text style={[styles.creditText, { color: colors.subText }]}>
        Developed by I&I Solutions
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },
  headerTitle: { fontSize: 22, fontWeight: '800' },
  headerSubtitle: { fontSize: 12, marginTop: 2, marginBottom: 16 },
  card: { borderRadius: 18, padding: 16, borderWidth: 1, marginBottom: 12, alignItems: 'center' },
  avatarWrapper: { position: 'relative', marginBottom: 8 },
  avatarImage: { width: 88, height: 88, borderRadius: 44, borderWidth: 3 },
  avatarPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  cameraBadge: { position: 'absolute', bottom: 0, right: 0, padding: 7, borderRadius: 18 },
  pickText: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  label: { fontSize: 13, fontWeight: '700', alignSelf: 'flex-start', marginBottom: 6 },
  themeHint: { fontSize: 11, alignSelf: 'flex-start', marginBottom: 10 },
  input: {
    width: '100%',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    fontSize: 14,
    marginBottom: 12,
  },
  bioInput: { height: 64, textAlignVertical: 'top' },
  themeGrid: { width: '100%', gap: 8 },
  themeChip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 2,
  },
  themeChipText: { fontWeight: '800', fontSize: 13 },
  saveBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 15,
    borderRadius: 14,
    gap: 8,
    marginTop: 4,
  },
  saveBtnText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  logoutBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
    marginTop: 12,
  },
  logoutBtnText: { color: '#E53E3E', fontWeight: '800', fontSize: 14 },
  spaceCode: { fontSize: 26, fontWeight: '900', letterSpacing: 3, textAlign: 'center', marginVertical: 10 },
  dangerBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    marginTop: 8,
  },
  dangerBtnText: { color: '#E53E3E', fontWeight: '800', fontSize: 13 },
  iconRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  iconBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 2,
  },
  creditText: {
    fontSize: 11,
    textAlign: 'center',
    marginTop: 20,
    fontWeight: '600',
  },
});
