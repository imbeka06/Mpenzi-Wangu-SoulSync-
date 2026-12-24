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
import { Camera, Save, Check, LogOut } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useTheme, ThemeKey, THEMES } from '../context/ThemeContext';

export default function SettingsScreen({
  userId,
  coupleId,
  onLogout,
}: {
  userId: string;
  coupleId: string;
  onLogout?: () => void;
}) {
  const { themeKey, setThemeKey, colors } = useTheme();

  const [displayName, setDisplayName] = useState('');
  const [aboutBio, setAboutBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [saving, setSaving] = useState(false);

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
      quality: 0.3,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      setAvatarUrl(result.assets[0].uri);
    }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      const validAvatar = avatarUrl.startsWith('http')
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
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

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
          Tap picture to choose photo from gallery
        </Text>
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
});
