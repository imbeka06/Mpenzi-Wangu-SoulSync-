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
import { Camera, Save, Check, LogOut, Users, UserMinus, EyeOff } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { doc, getDoc, setDoc, updateDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useTheme, ThemeKey, THEMES } from '../context/ThemeContext';
import { getAppIconName, isIconSwitchAvailable, setAppIcon } from '../lib/appIcon';
import { Gender, GENDER_OPTIONS, genderOf } from '../lib/gender';

export default function SettingsScreen({
  userId,
  coupleId,
  onLogout,
  onSpaceLeft,
}: {
  userId: string;
  coupleId: string;
  onLogout?: () => void;
  onSpaceLeft?: () => void;
}) {
  const { themeKey, setThemeKey, colors } = useTheme();

  const [displayName, setDisplayName] = useState('');
  const [aboutBio, setAboutBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [saving, setSaving] = useState(false);
  const [members, setMembers] = useState<string[]>([]);
  const [genders, setGenders] = useState<Record<string, string>>({});
  const [spaceStatus, setSpaceStatus] = useState('');
  const [spaceBusy, setSpaceBusy] = useState(false);
  const [iconName, setIconName] = useState<string | null>(null);
  const [iconBusy, setIconBusy] = useState(false);
  const [iconAvailable, setIconAvailable] = useState(false);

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

  useEffect(() => {
    setIconAvailable(isIconSwitchAvailable());
    setIconName(getAppIconName());
  }, []);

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
          : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200';

      const userRef = doc(db, 'users', userId);
      await setDoc(
        userRef,
        {
          displayName: displayName || 'My Mpenzi',
          aboutBio: aboutBio || 'In love 💕',
          avatarUrl: validAvatar,
          themeKey,
          coupleId,
          gender: gender || '',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      if (gender && coupleId) {
        await updateDoc(doc(db, 'couples', coupleId), {
          genders: { ...genders, [userId]: gender },
        }).catch(() => {});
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
          <Image
            source={{
              uri: avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200',
            }}
            style={[styles.avatarImage, { borderColor: colors.primary }]}
          />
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
          This sets Mwezi Care. A female logs her own periods. A male has no periods and opens Partner View.
        </Text>
        <View style={styles.iconRow}>
          {GENDER_OPTIONS.map((g) => {
            const active = gender === g.key;
            return (
              <TouchableOpacity
                key={g.key}
                style={[
                  styles.iconBtn,
                  {
                    borderColor: active ? colors.primary : colors.border,
                    backgroundColor: active ? colors.primary : colors.background,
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
});
